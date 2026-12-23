import assert from "node:assert/strict";
import test from "node:test";
import {blue, BlueAsyncRes, BlueResMan, BluePaths, BufferRes, CjsBlueResFileSystemFetch} from "../../npm/dist/blue/index.js";
import {exposure as be} from "../../npm/dist/blue/exposure/be.js";
import "../support/frameLoop.js";

function setup(t, whole = false, onRequest = null)
{
  const previous = {manager:blue.resMan, paths:blue.paths};
  const source = Uint8Array.from([10,11,12,13,20,21,22,23]);
  const calls = [];
  const paths = new BluePaths();
  paths.RegisterFileSystem(new CjsBlueResFileSystemFetch({paths:{res:"https://fixture.invalid/"}, fetch:async (url, options) =>
  {
    const range = (options.headers ?? {}).Range;
    calls.push(range ?? null);
    if (onRequest !== null) await onRequest(range ?? null);
    if (!range || whole) return new Response(source, {status:200});
    const [, a, b] = /^bytes=(\d+)-(\d+)$/u.exec(range);
    const start=Number(a), end=Math.min(Number(b),source.length-1);
    return new Response(source.slice(start,end+1), {status:206, headers:{"Content-Range":`bytes ${start}-${end}/${source.length}`}});
  }}));
  const manager = new BlueResMan();
  blue.paths=paths; blue.resMan=manager;
  manager.RegisterObjectLoader("bin", data=>data);
  manager.RegisterExtension("bin",BufferRes);
  t.after(() => { try { manager.Clear(); } finally { blue.resMan=previous.manager; blue.paths=previous.paths; } });
  return {manager, source, calls};
}

test("BufferRes whole bytes are copied on public read", async t =>
{
  const {manager,source}=setup(t);
  const res=await manager.FetchResource("res:/bank.bin");
  const bytes=await res.GetBytes();
  assert.deepEqual(Array.from(new Uint8Array(bytes)),Array.from(source));
  new Uint8Array(bytes)[0]=99;
  assert.equal((await res.GetByteView())[0],10);
  assert.equal(res.GetMemoryUsage(),8);
});

test("distinct bounded resource queries acquire distinct physical intervals", {timeout:10000}, async t =>
{
  const gate=deferred(),entered=deferred();
  t.after(()=>gate.resolve());
  let count=0;
  const {manager,calls}=setup(t,false,async()=>{if(++count===2)entered.resolve();await gate.promise;});
  const pending=Promise.all([0,4].map(offset=>manager.FetchResource(`res:/bank.bin?offset=${offset}&byteLength=4`)));
  await entered.promise;
  assert.equal(calls.length,2,"distinct physical intervals are both pending before either is released");
  gate.resolve();
  const pair=await pending;
  assert.notEqual(pair[0],pair[1]);
  assert.deepEqual(await Promise.all(pair.map(async res=>Array.from(await res.GetByteView()))),[[10,11,12,13],[20,21,22,23]]);
  assert.deepEqual(calls.sort(),["bytes=0-3","bytes=4-7"]);
  assert.equal(pair[0].GetMemoryUsage(),4);
});

test("same bounded resource identity shares one load", async t =>
{
  const {manager,calls}=setup(t);
  const path="res:/bank.bin?offset=2&byteLength=3";
  const pair=await Promise.all([manager.FetchResource(path),manager.FetchResource(path)]);
  assert.equal(pair[0],pair[1]);
  assert.deepEqual(Array.from(await pair[0].GetByteView()),[12,13,20]);
  assert.deepEqual(calls,["bytes=2-4"]);
});

test("ignored Range retains and accounts the whole physical allocation", async t =>
{
  const {manager,calls}=setup(t,true);
  const res=await manager.FetchResource("res:/bank.bin?offset=2&byteLength=3");
  assert.deepEqual(Array.from(await res.GetByteView()),[12,13,20]);
  assert.equal(res.GetMemoryUsage(),8);
  assert.deepEqual(calls,["bytes=2-4"]);
});

test("invalid resource bounds reject without a physical read", async t =>
{
  const {manager,calls}=setup(t);
  await assert.rejects(manager.FetchResource("res:/bank.bin?offset=-1&byteLength=2"),RangeError);
  assert.deepEqual(calls,[]);
});

function deferred()
{
  let resolve;
  const promise=new Promise(done=>{resolve=done;});
  return {promise,resolve};
}

class OrdinaryDecodedResource extends BlueAsyncRes
{
  data = null;
  _DoLoad() { this.data=this._dataStream.data;return BlueAsyncRes.LoadingResult.LR_SUCCESS; }
  _DoPrepare() { return this.data!==null; }
}
be.define({name:"BufferWindowOrdinaryDecodedResource",chainTo:BlueAsyncRes})(OrdinaryDecodedResource);

test("ordinary non-buffer decode queries still share one pending complete read",{timeout:10000},async t=>
{
  const gate=deferred(),entered=deferred();
  t.after(()=>gate.resolve());
  const {manager,calls,source}=setup(t,false,async()=>gate.promise);
  manager.RegisterObjectLoader("binraw",data=>data);
  manager.RegisterExtension("binraw",OrdinaryDecodedResource);
  const reads=[];
  const original=manager._ReadResource;
  manager._ReadResource=function(context,options)
  {
    reads.push({path:context.path,key:BlueResMan._getReadOperationKey(context)});
    const result=original.call(this,context,options);
    if(reads.length===2)entered.resolve();
    return result;
  };
  const a=manager.GetResource("res:/bank.bin?decode=left",{ex:"raw"});
  const b=manager.GetResource("res:/bank.bin?decode=right",{ex:"raw"});
  const done=Promise.all([manager.Ready(a),manager.Ready(b)]);
  await entered.promise;
  assert.equal(calls.length,1);
  assert.deepEqual(calls,[null]);
  assert.equal(reads[0].key,reads[1].key);
  assert.deepEqual(reads.map(row=>row.path),["res:/bank.bin","res:/bank.bin"]);
  gate.resolve();
  await done;
  assert.notEqual(a,b);
  assert.deepEqual(Array.from(a.data),Array.from(source));
  assert.deepEqual(Array.from(b.data),Array.from(source));
});
