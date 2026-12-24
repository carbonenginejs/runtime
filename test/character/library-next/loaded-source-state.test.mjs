import assert from "node:assert/strict";
import test from "node:test";
import {classes,runtime} from "./support.mjs";
const {blue}=await runtime("blue/index.js");

test("internal loaded-source lookup observes completed success only and never acquires or waits", async t =>
{
    const previous=blue.resMan;let calls=0,resolve,reject;
    blue.resMan={LoadObject:()=>{calls++;return new Promise((yes,no)=>{resolve=yes;reject=no;});}};
    t.after(()=>{blue.resMan=previous;});
    const manager=new classes.CjsAvatarNextDataMgr(),path="res:/synthetic/model.black";
    assert.equal(manager._FindLoadedSourceData(path),null);assert.equal(calls,0);
    const pending=manager.LoadSourceData(path);await Promise.resolve();
    assert.equal(manager._FindLoadedSourceData(path),null);assert.equal(calls,1);
    const model={name:"loaded"};resolve(model);assert.equal(await pending,model);
    assert.equal(manager._FindLoadedSourceData(path),model);assert.equal(calls,1);
    manager.Clear();assert.equal(manager._FindLoadedSourceData(path),null);
    const failed=manager.LoadSourceData(path);await Promise.resolve();resolve(null);
    assert.equal(await failed,null);assert.equal(manager._FindLoadedSourceData(path),null);
    const thrown=manager.LoadSourceData(path);await Promise.resolve();reject(new Error("failed acquisition"));
    await assert.rejects(thrown,/failed acquisition/);assert.equal(manager._FindLoadedSourceData(path),null);
    assert.equal(calls,3);
});
