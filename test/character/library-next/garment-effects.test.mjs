import assert from "node:assert/strict";
import test from "node:test";
import {runtime} from "./support.mjs";
await runtime("trinity/index.js");
const {CjsAvatarFactory, CjsAvatarBuildGarment, CjsAvatarBuildLayer} = await runtime("character/index.js");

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
