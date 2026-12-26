import { CjsAvatarDataMgr } from "../../../npm/dist/character/avatar/data/CjsAvatarDataMgr.js";
// Shared factory execution keeps the original ordering and failure publication contract.
import assert from "node:assert/strict";
import test from "node:test";
import { CjsAvatarFactory, CjsAvatarBuildBody, CjsAvatarBuildLayer, CjsAvatarBuildGarment } from "../../../npm/dist/character/index.js";
import { CjsAvatarModelData } from "../../../npm/dist/character/avatar/CjsAvatarModelData.js";
import { TriBatchType } from "../../../npm/dist/global/consts/graphics/index.js";
import { Tr2Effect } from "../../../npm/dist/trinity/shader/Tr2Effect.js";
import { Tr2FloatParameter } from "../../../npm/dist/trinity/shader/parameter/Tr2FloatParameter.js";

test("prepared execution retains phase order, exact failures/options and the old entry's reads", t =>
{
    const factory = new CjsAvatarFactory(), events = [], definition = {};
    const rules = { parts: ["skin"] }, failures = [{ name: "hair", path: "failed", read: false }];
    const options = new Map([["skin", { path: "skin/test" }]]), reads = { foundation: "same" };
    const data = { rules, failures, consumers: new Map(), sex: { root: "res:/test/" },
        generic: { buildOrder: [{ buildClass: "CjsAvatarBuildBody" }, { buildClass: "CjsAvatarBuildLayer" }] } };
    const doll = { MoveMeshesFirst(names) { assert.deepEqual(names, []); events.push("first"); },
        AddConsumers(value) { assert.equal(value, data.consumers); events.push("consumers"); },
        SetDebugData(value) { assert.equal(value, data.generic); events.push("debug"); } };
    for (const [owner, name, event] of [[CjsAvatarBuildBody, "setup", "body"], [CjsAvatarBuildLayer, "setup", "layer"],
        [CjsAvatarBuildLayer, "compose", "compose"], [CjsAvatarBuildLayer, "bind", "bind"]])
        t.mock.method(owner, name, handed => { assert.equal(handed, data); events.push(event); });
    t.mock.method(factory, "_GetReads", (def, handed, opts) => {
        assert.equal(def, definition); assert.equal(handed, data); assert.equal(opts, options); events.push("reads"); return reads;
    });
    factory.BuildPrepared(definition, doll, data, options, "res:/test/archetypes/aashape");
    assert.deepEqual(events, ["body", "layer", "first", "consumers", "compose", "bind", "debug", "reads"]);
    assert.deepEqual(doll.build, { rules, failures, options, archetype: "res:/test/archetypes/aashape", reads });
    assert.equal(doll.build.failures, failures);
    assert.equal(doll.build.options, options);
    events.length = 0;
    t.mock.method(factory, "GetArchetypeName", () => "archetype");
    t.mock.method(factory, "_ApplyBuildRules", (def, failed, select) => {
        assert.equal(def, definition); assert.deepEqual(failed, []);
        assert.deepEqual(select({ parts: ["archetype", "skin"] }), ["skin"]);
        events.push("rules"); return { rules, failures };
    });
    t.mock.method(factory, "ReadBuildData", (def, result, failed) => {
        assert.equal(result, rules); assert.equal(failed, failures); events.push("data"); return data;
    });
    t.mock.method(factory, "_GetOptionFolders", () => options);
    t.mock.method(factory, "_GetArchetypePath", () => "res:/test/archetypes/aashape");
    factory.BuildFromDefinition(definition, doll);
    assert.deepEqual(events, ["rules", "data", "body", "layer", "first", "consumers", "compose", "bind", "debug", "reads"]);
    assert.equal(doll.build.failures, failures);
});

test("a failed prepared step prevents composition and publication of build state", t =>
{
    const factory = new CjsAvatarFactory(), failure = new Error("step failed"), doll = {};
    t.mock.method(CjsAvatarBuildBody, "setup", () => { throw failure; });
    t.mock.method(CjsAvatarBuildLayer, "compose", () => assert.fail("must not compose"));
    assert.throws(() => factory.BuildPrepared({}, doll,
        { rules: {}, failures: [], generic: { buildOrder: [{ buildClass: "CjsAvatarBuildBody" }] } }, new Map(), "res:/test"), error => error === failure);
    assert.equal(Object.hasOwn(doll, "build"), false);
});

test("area values retain authored textures and apply matching rules in declaration order", () =>
{
    const rules = [
        { categories: ["body"], batches: [], regions: [], parameters: { Tint: [2, 2, 2, 2] } },
        { categories: ["hair"], batches: [], regions: [], parameters: { Tint: [3, 3, 3, 3] } },
        { categories: ["body"], batches: ["TRIBATCHTYPE_OPAQUE"], regions: [], parameters: { Tint: [4, 4, 4, 4] } }
    ];
    const shaders = new Map([["test.fx", { defaultTextures: { A: "res:/default", B: "res:/kept" },
        defaultParameters: { Tint: [1, 1, 1, 1] }, rules }]]);
    const provided = { textures: { A: "res:/authored", B: "" }, parameters: {} };
    const answer = CjsAvatarModelData.resolveAreaValues("test.fx", "body", TriBatchType.TRIBATCHTYPE_OPAQUE,
        provided, { textureAtlasParameter: "Atlas" }, shaders, { atlas: {} });
    assert.deepEqual(answer, { region: null, textures: { A: "res:/authored", B: "res:/kept" }, parameters: { Tint: [4, 4, 4, 4] } });
    answer.parameters.Tint[0] = 99;
    assert.equal(rules[2].parameters.Tint[0], 4);
    assert.throws(() => CjsAvatarModelData.resolveAreaValues("missing.fx", "body", 0, provided,
        { textureAtlasParameter: "Atlas" }, shaders, { atlas: {} }), /No generic area shader data/);
});

test("an unchanged authored float needs no Vector4 write, but a changed float is refused", () =>
{
    const effect = new Tr2Effect(), scalar = new Tr2FloatParameter();
    effect.effectFilePath = "res:/test.fx"; scalar.name = "Amount"; scalar.SetValue(0.25); effect.parameters.push(scalar);
    const record = { defaultTextures: {}, defaultParameters: {}, rules: [] }, shaders = new Map([["test.fx", record]]);
    const read = () => CjsAvatarModelData.getEffectSetup(effect, "body", TriBatchType.TRIBATCHTYPE_OPAQUE,
        "synthetic area", { textureAtlasParameter: "Atlas" }, shaders, { atlas: {} });
    assert.deepEqual(read(), { region: null, setup: { textures: {}, parameters: {} } });
    record.rules.push({ categories: [], batches: [], regions: [], parameters: { Amount: [0.5, 0.5, 0.5, 0.5] } });
    assert.throws(read, /authors Amount as other than a Vector4/);
    assert.equal(scalar.GetValue(), 0.25);
});

test("shader declarations reject unknown batch and region names", () =>
{
    const rule = { categories: [], batches: [{ str: "invalid" }], regions: [], parameters: [] };
    const generic = { areaShaders: [{ shader: "test.fx", defaultTextures: [], defaultParameters: [], rules: [rule] }] };
    assert.throws(() => CjsAvatarModelData.areaShaderData(generic, { atlas: {} }), /unknown batch invalid/);
    rule.batches = []; rule.regions = [{ str: "invalid" }];
    assert.throws(() => CjsAvatarModelData.areaShaderData(generic, { atlas: {} }), /unknown region invalid/);
});

test("shared copy measurement preserves named-mesh matching, maximum overlap and failed raw mesh handling", async t =>
{
    assert.equal(typeof CjsAvatarModelData.measureMeshCopy, "function");
    const mesh=(name,path,index=0)=>({name,geometryResPath:path,meshIndex:index});
    const model={meshes:[mesh("unmatched","must-not-read"),mesh("half","copy-half"),mesh("full","copy-full"),mesh("missing","missing",7)]};
    const carrier={meshes:[mesh("half","source"),mesh("full","source"),mesh("missing","source")]};
    const positions=new Map([["copy-half",[0,0,0,1,1,1]],["copy-full",[0,0,0,0,0,0]],["source",[0,0,0]]]);
    const calls=[];
    const read=async path=>{calls.push(path);return {GetGrannyMesh:()=>positions.has(path)?{vertex:{position:positions.get(path)}}:null};};
    assert.equal(await CjsAvatarModelData.measureMeshCopy(model,carrier,read,10000),1);
    assert.equal(calls.includes("must-not-read"),false);
    assert.equal(await CjsAvatarModelData.measureMeshCopy({meshes:[mesh("half","failed")]},carrier,async()=>null,10000),0);
    assert.equal(CjsAvatarModelData.meshCopyShare([0,0,0,0,0,0,1,1,1],[0,0,0],10000),0.5);
    assert.equal(CjsAvatarModelData.meshCopyShare([],[0,0,0],10000),0);
    const manager=new CjsAvatarDataMgr();
    t.mock.method(manager,"GetModelData",path=>path==="model"?model:carrier);
    t.mock.method(CjsAvatarDataMgr,"readGranny",read);
    manager._genericData={meshCopyPositionScale:10000};
    await manager.LoadMeshCopyData([{model:"model",carrier:"carrier"}]);
    assert.equal(manager.GetMeshCopyData("model","carrier"),1);
    const count=calls.length;
    await manager.LoadMeshCopyData([{model:"model",carrier:"carrier"}]);
    assert.equal(calls.length,count,"old manager keeps its existing per-pair cache");
});

test("old preparation forwards its exact effect list; garment setup uses the prepared part's list", t =>
{
    const factory=new CjsAvatarFactory(), effects=[{name:"old",value:"replacement"}];
    factory.SetDataMgr({GetPartTypeData:()=>({archetype:true})});
    const read=factory._ReadPartSource({sex:"female",GetPart:()=>({})},"archetype",{sexes:[{name:"female",root:"res:/"}],garmentEffects:effects},new Map(),null);
    assert.equal(read.effects,effects);
    const own=[{name:"typed-owner",value:"typed-replacement"}];
    read.effects=own;read.model={areas:[],meshes:[]};read.partType={consumer:"garment",areaConsumers:[]};
    t.mock.method(CjsAvatarBuildLayer,"drawAreas",()=>{});
    t.mock.method(CjsAvatarBuildLayer,"effectsOf",()=>[]);
    let swaps=0;
    t.mock.method(CjsAvatarBuildLayer,"swapEffects",(_data,_slot,_effects,rows)=>{swaps++;assert.equal(rows,own);});
    t.mock.method(CjsAvatarBuildLayer,"addModel",()=>{});
    let installed;
    const slot=CjsAvatarBuildGarment.setupPart({generic:{garmentEffects:effects}},read,{SetSlot:(_name,value)=>{installed=value;}});
    assert.equal(installed,slot);assert.equal(swaps,1);
});
