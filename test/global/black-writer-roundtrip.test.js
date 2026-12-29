import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import "../../npm/dist/trinity/index.js";
import "../../npm/dist/sof/index.js";
import { BlackWriter } from "../../npm/dist/blue/formats/black/BlackWriter.js";
import { BlackReader } from "../../npm/dist/blue/formats/black/BlackReader.js";
import { CjsByteWriter } from "@carbonenginejs/resources/format";
import { blue } from "../../npm/dist/blue/index.js";
import { BlueMemberIterator } from "../../npm/dist/blue/exposure/BlueMemberIterator.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { EveSOFDataDecalIndexBuffer } from "../../npm/dist/sof/shared/EveSOFDataDecalIndexBuffer.js";
import { StubResMan } from "../support/stubResMan.js";

function read(bytes)
{
  const reader=new BlackReader();reader.SetDoInitialize(false);
  const object=reader.ReadFromStream(bytes);
  assert.notEqual(object,null,reader.GetErrorMessage());return object;
}
function write(object)
{
  const out=new CjsByteWriter();
  new BlackWriter().WriteObjectToStream(object,{Write(bytes,size){out.bytes(bytes.subarray(0,size));return size;}});
  return out.toBytes();
}

// Native persisted values, class identity and both directions of reference sharing.
function compare(before,after)
{
  const forward=new Map(),reverse=new Map();let objects=0,scalars=0;
  function visit(a,b,path)
  {
    if(a===null || b===null || typeof a!=="object" || typeof b!=="object")
    {assert.equal(b,a,path);++scalars;return;}
    if(forward.has(a)){assert.equal(b,forward.get(a),path+" shared identity");return;}
    assert.ok(!reverse.has(b),path+" merged identity");forward.set(a,b);reverse.set(b,a);
    assert.equal(b.constructor,a.constructor,path+" class/storage");
    if(Array.isArray(a)||ArrayBuffer.isView(a))
    {assert.equal(b.length,a.length,path+" length");for(let i=0;i<a.length;++i)visit(a[i],b[i],path+"["+i+"]");return;}
    if(a instanceof Map){assert.equal(b.size,a.size,path+" map size");for(const [key,value] of a)visit(value,b.get(key),path+"."+key);return;}
    const info=ClassInfo.getData(a.constructor);
    if(info!==null && info.structureDefinition===null)
    {
      ++objects;
      for(const it=new BlueMemberIterator(a);!it.Eof();it.Next())
      {
        const row=it.Entry();
        visit(it.Var()[row.slot],it.Var(b)[row.slot],path+"."+row.name);
      }
    }
    else for(const key of Object.keys(a))visit(a[key],b[key],path+"."+key);
  }
  visit(before,after,"root");return {objects,scalars};
}

test("native SOF decal custom block preserves 32-bit indices", () =>
{
  const original=new EveSOFDataDecalIndexBuffer();
  original.indexBuffer=new Uint32Array([0,65535,65536,0xffffffff]);
  const copy=read(write(original));
  assert.equal(copy.constructor,EveSOFDataDecalIndexBuffer);assert.deepEqual(copy.indexBuffer,original.indexBuffer);
});

test("one existing resource round-trips live native values and topology",{
  skip:!process.env.BLACK_WRITER_RESOURCE_SERVICE || !process.env.BLACK_WRITER_RESOURCE_BUILD ? "set BLACK_WRITER_RESOURCE_SERVICE and BLACK_WRITER_RESOURCE_BUILD" : false
},async t=>
{
  const resource="dx9/model/ship/iconpreview/previewturretship.black";
  const build=process.env.BLACK_WRITER_RESOURCE_BUILD;
  const response=await fetch(new URL(`eve/${build}/resources/${resource}`,process.env.BLACK_WRITER_RESOURCE_SERVICE),{signal:AbortSignal.timeout(30000)});
  assert.equal(response.status,200);
  const bytes=new Uint8Array(await response.arrayBuffer());
  const previous=blue.resMan;blue.resMan=new StubResMan();t.after(()=>{blue.resMan=previous;});
  const original=read(bytes),emitted=write(original),restored=read(emitted);
  const result=compare(original,restored);
  assert.ok(result.objects>0);
  t.diagnostic(JSON.stringify({resource,build,inputBytes:bytes.length,inputSha256:createHash("sha256").update(bytes).digest("hex"),outputBytes:emitted.length,outputSha256:createHash("sha256").update(emitted).digest("hex"),...result}));
});
