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

const garmentNames = {topOuter:"shirtmilf01_lightgrey",outer:"spacesuit_01_top_f_white"};
const outerModel = "res:/graphics/character/female/paperdoll/outer/spacesuit_top_01/spacesuit01f.black";
function dressed(state)
{
    const definition=naked("female");
    for(const [name,option] of Object.entries(garmentNames))
    {
        if(name==="outer"&&state===0)continue;
        const part=new CjsAvatarPart();part.option=option;part.enabled=name!=="topOuter"||state!==2;
        definition.SetPart(name,part);
    }
    return definition;
}

async function oldBuild(manager,state)
{
    const factory=new CjsAvatarFactory();factory.SetDataMgr(manager);
    const definition=dressed(state), load=manager.LoadModelData.bind(manager);
    try {
        assert.equal(await factory.LoadRecords(definition),true);
        if(state===3)manager.LoadModelData=async names=>{
            const good=await load(names.filter(path=>path!==outerModel));return good&&!names.includes(outerModel);
        };
        assert.equal(await factory.LoadModels(definition),state!==3);
        if(state===4)
        {
            const read=factory._ReadPartSource.bind(factory);
            factory._ReadPartSource=(def,name,...args)=>{if(name==="outer")throw new Error("Synthetic absent selected map tier");return read(def,name,...args);};
        }
        const settled=factory._ApplyBuildRules(definition,[],rules=>rules.parts.filter(name=>name!=="archetype"));
        const inputs=factory.ReadRulesData(definition), data=factory.ReadBuildData(definition,settled.rules,settled.failures);
        return {build:buildSummary(factory,definition,{data,options:inputs.options,archetypeResPath:"res:/graphics/character/female/paperdoll/archetypes/aashape"}),copies:inputs.copies,rules:settled.rules};
    } finally {manager.LoadModelData=load;}
}

async function nextBuild(manager,state)
{
    const load=manager.LoadSourceData.bind(manager), set=manager.GetLibrary().female.outer;
    let original=null;
    try {
        if(state===3)manager.LoadSourceData=path=>path===outerModel?Promise.resolve(null):load(path);
        if(state===4)
        {
            original=await set.Fetch(garmentNames.outer);
            const invalid=await set.Fetch(garmentNames.outer);invalid.maps[0].tiers.Remove(-1);set.Set(garmentNames.outer,invalid);
        }
        const definition=dressed(state),eyelashName=manager.GetLibrary().female.eyelashes.ListNames()[0];
        const prepared=await CjsAvatarNextBuildData.fetchWearable(manager,definition,eyelashName);
        return {build:buildSummary(new CjsAvatarFactory(),definition,prepared),copies:prepared.ruleInputs.copies,rules:prepared.data.rules};
    } finally {manager.LoadSourceData=load;if(original!==null)set.Set(garmentNames.outer,original);}
}

test("matched cold and warm histories preserve garment models, copies and early/late failure behavior", {skip:resources.skip??false,timeout:240000}, async t =>
{
    device(t);
    const paths=[".type",".yaml",".color",".base",".proj",".png",".red",".black",".dds",".gr2"].flatMap(ext=>resources.Paths(ext));
    let dispose=await content(paths,path=>resources.Read(path));
    const expected=[];
    for(let state=0;state<5;state++)
    {
        const manager=new CjsAvatarDataMgr();manager.SetData(CjsAvatarDataMgr.shippedData());
        try {expected.push(await oldBuild(manager,state));}finally{manager._UnregisterBuilders();}
    }
    assert.deepEqual(expected[3].build.failures,[{name:"outer",path:outerModel,read:false}]);
    assert.ok(expected[3].rules.parts.includes("topOuter"),"early missing model reveals the shirt");
    assert.deepEqual(expected[4].build.failures,[{name:"outer",path:"res:/graphics/character/female/paperdoll/outer/spacesuit_top_01",read:true},
        {name:"topOuter",path:"res:/graphics/character/female/paperdoll/topouter/shirtmilf01/shirtmilf01.black",read:false}]);
    const oldWarm=new CjsAvatarDataMgr();oldWarm.SetData(CjsAvatarDataMgr.shippedData());let warm;
    try {await oldBuild(oldWarm,0);warm=await oldBuild(oldWarm,4);}finally{oldWarm._UnregisterBuilders();}
    assert.deepEqual(warm.build.failures,[{name:"outer",path:"res:/graphics/character/female/paperdoll/outer/spacesuit_top_01",read:true}]);
    assert.ok(warm.rules.parts.includes("topOuter"),"warm old manager retains the previously acquired shirt");
    dispose();dispose=await content(paths,path=>resources.Read(path));
    let document;const observed=[];
    for(let state=0;state<5;state++)
    {
        const manager=new classes.CjsAvatarNextDataMgr();
        try {
            await manager.LoadSources(true);
            const actual=await nextBuild(manager,state);
            assert.deepEqual(actual,expected[state],"cold source state "+state);
            observed.push({mode:"source",history:"cold",state,meshes:actual.build.meshes.length,failures:actual.build.failures,copies:actual.copies});
            if(state===2)
            {
                const library=manager.GetLibrary(),saved=new classes.CjsAvatarNextLibrary(),eyelashName=library.female.eyelashes.ListNames()[0];
                for(const [name,option] of Object.entries({archetype:"aashape",...garmentNames,eyelashes:eyelashName}))
                    for(const row of library.female[name].listing) if(row.name===option) saved.female[name].listing.Append(row);
                for(const row of library.female.parts.listing) saved.female.parts.listing.Append(row);
                document=CjsYamlFormat.write(classes.CjsAvatarNextLibraryBuilder.getValues(saved));
            }
        }finally{manager.Clear();}
    }
    const nextWarm=new classes.CjsAvatarNextDataMgr();
    try {
        await nextWarm.LoadSources(true);await nextBuild(nextWarm,0);
        const actual=await nextBuild(nextWarm,4);
        assert.deepEqual(actual,warm,"warm source shirt then both with late outer failure");
        observed.push({mode:"source",history:"shirt-to-late-outer-failure",failures:actual.build.failures,copies:actual.copies});
    }finally{nextWarm.Clear();dispose();}
    const savedPath="res:/wearable-models.cjsavatar",requests=[];
    dispose=await content([savedPath],async path=>{
        requests.push(path);if(path===savedPath)return new TextEncoder().encode(document);
        assert.ok(!/\.(type|yaml|color|base|proj)$/u.test(path),"No authored-source fallback: "+path);
        return resources.Read(path);
    });
    try {
        for(let state=0;state<5;state++)
        {
            const manager=new classes.CjsAvatarNextDataMgr();
            try {
                assert.equal(await manager.LoadData(savedPath),true);
                const actual=await nextBuild(manager,state);
                assert.deepEqual(actual,expected[state],"cold prebuilt state "+state);
                observed.push({mode:"prebuilt",history:"cold",state,meshes:actual.build.meshes.length,failures:actual.build.failures,copies:actual.copies});
            }finally{manager.Clear();}
        }
        const manager=new classes.CjsAvatarNextDataMgr();
        try {
            assert.equal(await manager.LoadData(savedPath),true);await nextBuild(manager,0);
            const actual=await nextBuild(manager,4);
            assert.deepEqual(actual,warm,"warm prebuilt shirt then both with late outer failure");
            observed.push({mode:"prebuilt",history:"shirt-to-late-outer-failure",failures:actual.build.failures,copies:actual.copies});
        }finally{manager.Clear();}
        if(process.env.CJS_WEARABLE_REPORT)fs.writeFileSync(process.env.CJS_WEARABLE_REPORT,JSON.stringify({resourceBuild:resources.build,observed,prebuiltRequests:requests},null,2));
    }finally{dispose();}
});
