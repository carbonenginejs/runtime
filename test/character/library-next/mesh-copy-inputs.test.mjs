import assert from "node:assert/strict";
import test from "node:test";
import {runtime} from "./support.mjs";
const {CjsAvatarModelData} = await runtime("character/avatar/CjsAvatarModelData.js");
const {CjsAvatarDataMgr} = await runtime("character/avatar/data/CjsAvatarDataMgr.js");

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
