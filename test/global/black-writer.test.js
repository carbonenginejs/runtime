import assert from "node:assert/strict";
import test from "node:test";
import { BlackWriter } from "../../npm/dist/blue/formats/black/BlackWriter.js";
import { BlackReader } from "../../npm/dist/blue/formats/black/BlackReader.js";
import { YamlReader } from "../../npm/dist/blue/formats/yaml/YamlReader.js";
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import { ICustomPersist } from "../../npm/dist/blue/exposure/interfaces/ICustomPersist.js";
import { BlueStructureList } from "../../npm/dist/blue/exposure/BlueStructureList.js";
import { MemStream } from "../../npm/dist/blue/io/MemStream.js";
import { BlueDict } from "../../npm/dist/blue/exposure/BlueDict.js";
import { BlueList } from "../../npm/dist/blue/exposure/BlueList.js";
import { be, meta, type } from "../../npm/dist/blue/exposure/index.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { bindListMember } from "../support/listMembers.js";
import { Fixture, concat, i32, u16 } from "../support/blackFixture.js";
// Registers TriMatrix, whose statics translate a wrapped TriMatrix member.
import "../../npm/dist/character/trinity/trinityCore/TriMatrix.js";

function register(Constructor, fields, extra = {})
{
  for (const [key, declaration] of Object.entries(fields)) meta.decorateField(Constructor, key, declaration);
  be.define({ name: Constructor.name, inherit: [ IRoot ],
    members: Object.keys(fields).map(key => [be.ATTR, key, be.READWRITE | be.PERSIST]), ...extra })(Constructor);
}

function write(root, writer = new BlackWriter())
{
  const out = new MemStream();
  writer.WriteObjectToStream(root, out);
  const bytes = out.LockData().slice(0, out.GetSize());
  out.UnlockData();
  return bytes;
}

function read(bytes)
{
  const reader = new BlackReader();
  reader.SetDoInitialize(false);
  const root = reader.ReadFromStream(bytes);
  assert.notEqual(root, null, reader.GetErrorMessage());
  return root;
}

function payload(bytes)
{
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const narrowEnd = 12 + view.getUint32(8, true);
  const start = narrowEnd + 4 + view.getUint32(narrowEnd, true);
  return bytes.subarray(start);
}

test("BlackWriter header, tables, declared order and default elision match independent byte fixture", () =>
{
  class BlackWriterOrdered extends IRoot { second=0; first=0; text=""; transient=0; }
  register(BlackWriterOrdered, {second:type.int32,first:type.int32,text:type.string,transient:type.int32}, {
    members:[[be.ATTR,"second",be.PERSIST],[be.ATTR,"first",be.PERSIST],[be.ATTR,"text",be.PERSIST],[be.ATTR,"transient",be.READWRITE]]
  });
  const root = Object.assign(new BlackWriterOrdered(), {second:22,first:11,text:"hello",transient:9});
  const f = new Fixture();
  // Fixture records names when members are supplied, so seed in the donor traversal order.
  for (const s of ["BlackWriterOrdered","second","first","text","hello"]) f.S(s);
  const expected = f.Finish(f.Object(1,"BlackWriterOrdered",[["second",i32(22)],["first",i32(11)],["text",f.S("hello")]]));
  const writer = new BlackWriter();
  const bytes = write(root,writer);
  assert.deepEqual(bytes,expected);
  assert.deepEqual(writer.GetStrings(),["BlackWriterOrdered","second","first","text","hello"]);
  assert.equal(writer.GetCurrentVersion(),1);
  assert.equal(writer.currentVersion,1);
  const copy=read(bytes);
  assert.equal(copy.constructor,BlackWriterOrdered);
  assert.deepEqual([copy.second,copy.first,copy.text,copy.transient],[22,11,"hello",0]);
  assert.deepEqual(payload(write(new BlackWriterOrdered())),concat([i32(1),i32(2),u16(0)]));
  writer._skipDefaults=false;
  assert.ok(write(new BlackWriterOrdered(),writer).length>write(new BlackWriterOrdered()).length);
  const table=writer.GetStrings();table.push("external");assert.ok(!writer.GetStrings().includes("external"));
});

test("narrow/wide tables intern separately, truncate at native zero and reset between documents", () =>
{
  class BlackWriterStrings extends IRoot { a=""; b=""; wide=""; wide2=""; shared=""; sharedWide=""; }
  register(BlackWriterStrings,{a:type.string,b:type.string,wide:type.wstring,wide2:type.wstring,shared:type.sharedString,sharedWide:type.sharedStringW});
  const root=Object.assign(new BlackWriterStrings(),{a:"é中",b:"é中\0ignored",wide:"wide 😀",wide2:"wide 😀\0ignored",shared:"é中",sharedWide:"wide 😀"});
  const writer=new BlackWriter(),copy=read(write(root,writer));
  // A shared string is written to, and read from, the table its plain form uses (IRootWriter.cpp:192-204, IRootReader.cpp:290-302).
  assert.deepEqual([copy.a,copy.b,copy.wide,copy.wide2,copy.shared,copy.sharedWide],["é中","é中","wide 😀","wide 😀","é中","wide 😀"]);
  assert.equal(writer.GetStrings().filter(s=>s==="é中").length,1);
  assert.deepEqual(writer.GetWStrings(),["wide 😀"]);
  write(null,writer);
  assert.deepEqual(writer.GetStrings(),[]);
  assert.deepEqual(writer.GetWStrings(),[]);
  assert.equal(writer._referenceMap.size,0);
  assert.deepEqual(payload(write(null)),i32(0));
});

test("native numeric widths, signed limits, unsigned64 and raw non-finite float bits", () =>
{
  class BlackWriterNumbers extends IRoot { byte=0; short=0; int=0; uint=0; big=0n; ubig=0n; float=0; double=0; yes=false; }
  register(BlackWriterNumbers,{byte:type.int8,short:type.int16,int:type.int32,uint:type.uint32,big:type.int64,ubig:type.uint64,float:type.float32,double:type.float64,yes:type.boolean});
  const root=Object.assign(new BlackWriterNumbers(),{byte:-128,short:-32768,int:-2147483648,uint:4294967295,big:-9223372036854775808n,ubig:18446744073709551615n,float:1.25,double:1.234567890123,yes:true});
  const copy=read(write(root));
  for(const key of Object.keys(root)) assert.equal(copy[key],root[key],key);
  const writer=new BlackWriter();writer._outputStream=new MemStream();
  writer._WriteFloat(NaN);writer._WriteFloat(-0);writer._WriteDouble(Infinity);writer._WriteDouble(-Infinity);
  const bytes=writer._outputStream.LockData().slice(0,writer._outputStream.GetSize()),view=new DataView(bytes.buffer);
  writer._outputStream.UnlockData();
  assert.ok(Number.isNaN(view.getFloat32(0,true)));
  assert.equal(view.getUint32(4,true),0x80000000);
  assert.equal(view.getFloat64(8,true),Infinity);assert.equal(view.getFloat64(16,true),-Infinity);
});

test("shared references, null pointers, nested lists and embedded parent defaults retain topology", () =>
{
  class BlackWriterLeaf extends IRoot { value=1; }
  register(BlackWriterLeaf,{value:type.int32});
  class BlackWriterTopology extends IRoot { left=null; right=null; nil=null; items=new BlueList(); constructor(){super();bindListMember(this.items,BlackWriterTopology,"items");} embedded=Object.assign(new BlackWriterLeaf(),{value:7}); }
  register(BlackWriterTopology,{left:type.rootRef(),right:type.rootRef(),nil:type.rootRef(),items:type.list("IRoot"),embedded:type.object.embed("BlackWriterLeaf")});
  const root=new BlackWriterTopology(),leaf=Object.assign(new BlackWriterLeaf(),{value:8});
  root.left=leaf;root.right=leaf;root.items.Append(leaf);root.items.Append(new BlackWriterLeaf());
  root.embedded.value=9;
  const writer=new BlackWriter();writer._skipDefaults=false;
  const copy=read(write(root,writer));
  assert.equal(copy.left,copy.right);assert.equal(copy.left,copy.items[0]);assert.notEqual(copy.left,copy.items[1]);
  assert.equal(copy.nil,null);assert.equal(copy.embedded.value,9);assert.equal(copy.embedded.constructor,BlackWriterLeaf);
  assert.notEqual(copy.embedded,copy.left);
  root.embedded.value=7;
  assert.equal(read(write(root)).embedded.value,7,"parent's embedded default survives elision");
});

test("writer emits cycles as aliases; native reader cannot resolve an unfinished definition", () =>
{
  class BlackWriterCycle extends IRoot { next=null; }
  register(BlackWriterCycle,{next:type.rootRef()});
  const root=new BlackWriterCycle();root.next=root;
  const bytes=write(root),reader=new BlackReader();reader.SetDoInitialize(false);
  assert.equal(new DataView(bytes.buffer).getInt32(bytes.length-4,true),1);
  assert.equal(reader.ReadFromStream(bytes),null);
  // BlackReader.cpp:327-339 checks only completed references, inserted after ReadMembers.
  // This alias is misread as a fresh definition and runs beyond this minimal file.
  assert.equal(reader.GetErrorMessage(),"next: Reading out of bounds");
});

test("packed rows honour native stride, mixed widths, vectors and column-major string interning order", () =>
{
  class BlackWriterRow { name=""; other=""; u=0; s=0; b=0; vector=new Float32Array(4); }
  for (const [key,decorator] of Object.entries({name:meta.struct.SHAREDSTRING_1(0),other:meta.struct.SHAREDSTRING_1(8),u:meta.struct.UINT32_1(16),s:meta.struct.SHORT_1(20),b:meta.struct.UBYTE_1(22),vector:meta.struct.FLOAT32_4(24)})) meta.decorateField(BlackWriterRow,key,decorator);
  meta.struct.define({size:48})(BlackWriterRow);meta.define(BlackWriterRow,{name:"BlackWriterRow"});
  class BlackWriterPacked extends IRoot { rows=new BlueStructureList(BlackWriterRow); after=0; }
  register(BlackWriterPacked,{rows:type.structList("BlackWriterRow"),after:type.int32});
  const root=new BlackWriterPacked();root.after=42;
  root.rows.Append(Object.assign(new BlackWriterRow(),{name:"a",other:"c",u:0xffffffff,s:-7,b:255,vector:new Float32Array([1,2,3,4])}));root.rows.Append(Object.assign(new BlackWriterRow(),{name:"b",other:"d",u:17,s:-2,b:8}));
  const writer=new BlackWriter(),bytes=write(root,writer),copy=read(bytes);
  assert.deepEqual(copy.rows,root.rows);assert.equal(copy.after,42);
  assert.deepEqual(writer.GetStrings().filter(s=>["a","b","c","d"].includes(s)),["a","b","c","d"]);
  const data=payload(bytes),view=new DataView(data.buffer,data.byteOffset,data.byteLength);
  // ref, class-size, class-name, member-name, count, stride precede the records.
  assert.equal(view.getInt32(12,true),2);assert.equal(view.getUint16(16,true),48);
  for(let i=0;i<2;++i)
  {
    const base=18+i*48;
    assert.deepEqual(Array.from(data.subarray(base+2,base+8)),[0,0,0,0,0,0]);
    assert.deepEqual(Array.from(data.subarray(base+40,base+48)),[0,0,0,0,0,0,0,0]);
  }
});

test("flat typed matrix and embedded math wrapper use their respective native layouts", () =>
{
  class BlackWriterMath extends IRoot { flat=new Float32Array(3); wrapped=new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]); }
  register(BlackWriterMath,{flat:type.vec3,wrapped:type.mat4.wrapped("TriMatrix")});
  const root=new BlackWriterMath();root.flat.set([1,2,3]);root.wrapped.set([4,5,6],12);
  const copy=read(write(root));
  assert.deepEqual(copy.flat,root.flat);assert.deepEqual(copy.wrapped,root.wrapped);
});

test("custom binary blocks preserve uint32 decal indices and write and release empty buffers", () =>
{
  class BlackWriterBinary extends IRoot
  {
    indices=new Uint32Array(0);releases=[];
    GetWriteBufferAndSize(name) {assert.equal(name,"indices");return new Uint8Array(this.indices.buffer);}
    ReleaseWriteBuffer(buffer) {this.releases.push(buffer);}
    AllocateReadBuffer(name,size) {assert.equal(name,"indices");this.indices=new Uint32Array(size/4);return new Uint8Array(this.indices.buffer);}
    SetBufferAndSize(name,buffer,size) {assert.equal(size,buffer.byteLength);}
  }
  meta.decorateField(BlackWriterBinary,"indices",type.uint32Array);
  register(BlackWriterBinary,{}, {interfaces:[ICustomPersist],members:[[be.ATTR_BINARY,"indices"]]});
  const root=new BlackWriterBinary();root.indices=new Uint32Array([0,65536,0xffffffff]);
  assert.deepEqual(read(write(root)).indices,root.indices);
  assert.deepEqual(root.releases[0],new Uint8Array(root.indices.buffer));
  root.indices=new Uint32Array(0);
  const writer=new BlackWriter();writer._skipDefaults=false;
  assert.equal(read(write(root,writer)).indices.length,0);
  assert.equal(root.releases.length,2);assert.equal(root.releases[1].byteLength,0);
  const emptyOwner={GetWriteBufferAndSize(){return new Uint8Array(0);},ReleaseWriteBuffer(value){assert.equal(value.byteLength,0);this.released=true;}};
  writer._outputStream=new MemStream();writer._WriteBinaryBlock(emptyOwner,"empty");
  assert.equal(emptyOwner.released,true);assert.equal(writer._outputStream.GetSize(),6);
});

test("repeated inherited member names remain independently emitted in Carbon chain order", () =>
{
  class BlackWriterBase extends IRoot { base=0; }
  register(BlackWriterBase,{base:type.int32},{members:[[be.ATTR,"same",be.PERSIST,"base"]]});
  class BlackWriterDerived extends BlackWriterBase { own=0; }
  register(BlackWriterDerived,{own:type.int32},{inherit:[BlackWriterBase],chainTo:BlackWriterBase,members:[[be.ATTR,"same",be.PERSIST,"own"]]});
  const root=Object.assign(new BlackWriterDerived(),{base:2,own:4});
  const data=payload(write(root));
  assert.deepEqual(data.subarray(10),concat([u16(1),i32(4),u16(1),i32(2)]));
});

test("Red-loaded live objects feed the writer directly without Graph extraction", () =>
{
  class BlackWriterRed extends IRoot { value=0; }
  register(BlackWriterRed,{value:type.int32});
  const reader=new YamlReader();reader.SetDoInitialize(false);
  const native=reader.CreateObjectFromString("type: BlackWriterRed\nvalue: 123\n");
  assert.equal(native.constructor,BlackWriterRed);
  const direct=Object.assign(new BlackWriterRed(),{value:123});
  assert.deepEqual(write(native),write(direct));assert.equal(read(write(native)).value,123);
});

test("writer declaration exposes Carbon methods and currentVersion", () =>
{
  const info=ClassInfo.exposeToBlue(BlackWriter);
  assert.equal(info.classId,"BlackWriter");
  assert.ok(info.memberTable.some(row=>row.name==="currentVersion"));
});

test("dictionary identity and native list null omission survive the native encoding", () =>
{
  class BlackWriterDictLeaf extends IRoot { value=3; }
  register(BlackWriterDictLeaf,{value:type.int32});
  class BlackWriterDict extends IRoot
  {
    values = new BlueDict();
    nativeItems = new BlueList();
    constructor()
    {
      super();
      bindListMember(this.nativeItems, BlackWriterDict, "nativeItems");
    }
  }
  register(BlackWriterDict,{values:type.object.embed("IBlueDict"),nativeItems:type.list("IRoot")});
  const root=new BlackWriterDict(),leaf=new BlackWriterDictLeaf();
  root.values.AssignSubscript("one",leaf);root.values.AssignSubscript("two",leaf);
  assert.equal(root.nativeItems.Append(null), false, "native admission refuses null");
  assert.equal(root.nativeItems.length, 0);
  // Deliberate raw storage fixture: exercise a stored null in the file, not Append admission.
  Array.prototype.push.call(root.nativeItems, null, leaf);
  assert.equal(root.nativeItems.length, 2);
  assert.equal(root.nativeItems[0], null);
  const copy=read(write(root));
  assert.equal(copy.values.Subscript("one"),copy.values.Subscript("two"));
  assert.equal(copy.nativeItems.length,1,"Carbon list semantics drop null entries");
  assert.equal(copy.nativeItems[0],copy.values.Subscript("one"));
});

test("Carbon ignores false stream writes and wraps string indices instead of extending the format", () =>
{
  const writer=new BlackWriter();
  assert.equal(writer.WriteObjectToStream(null,{Write(){return false;}}),null);
  assert.equal(writer._outputStream,null);
  for(let i=0;i<=65536;++i) assert.equal(writer._GetStringIndex(String(i)),i&0xffff);
  assert.equal(writer.GetStrings().length,65537);
});
