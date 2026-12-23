import assert from "node:assert/strict";
import test from "node:test";
import { parse } from "yaml";
import { IRootWriter } from "../../npm/dist/blue/format/IRootWriter.js";
import { YamlWriter } from "../../npm/dist/blue/formats/yaml/YamlWriter.js";
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import { IBlueObjectProxy } from "../../npm/dist/blue/interfaces/IBlueObjectProxy.js";
import { BlueStructureList } from "../../npm/dist/blue/exposure/BlueStructureList.js";
import { exposure as be } from "../../npm/dist/blue/exposure/be.js";
import { type } from "../../npm/dist/blue/exposure/type.js";
import { meta } from "../../npm/dist/blue/exposure/meta.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { BlueStructureDataType as T, VARTYPE } from "../../npm/dist/blue/exposure/consts/index.js";

// A test-local TriMatrix (the real one is decorated, so src cannot load it): its sixteen FLOAT members and the statics
// a wrapped member forwards to.
const MATRIX_ELEMENTS=["_11","_12","_13","_14","_21","_22","_23","_24","_31","_32","_33","_34","_41","_42","_43","_44"];
class TriMatrix
{
  static readWrapped(record,storage) { MATRIX_ELEMENTS.forEach((name,i)=>{ if(name in record) storage[i]=record[name]; }); }
  static writeWrapped(storage,defaults,skipDefaults)
  {
    const record={};
    MATRIX_ELEMENTS.forEach((name,i)=>{ if(!skipDefaults||storage[i]!==defaults[i]) record[name]=storage[i]; });
    return record;
  }
}
for(const name of MATRIX_ELEMENTS) meta.decorateField(TriMatrix,name,type.float32);
be.define({name:"TriMatrix",members:MATRIX_ELEMENTS.map(name=>[be.ATTR,name,be.PERSIST])})(TriMatrix);

test("with comparison disabled the writer still creates and releases a native comparison instance", () =>
{
  const calls = [];
  class Root extends IRoot
  {
    value = 3;
    Initialize() { assert.fail("comparison defaults must not initialize"); }
    Unlock() { calls.push("release default"); }
  }
  meta.decorateField(Root, "value", type.int32);
  be.define({name: "NativeWriterFactory", skipRegistration: true, inherit: [IRoot], members: [[be.ATTR, "value", be.PERSIST]]})(Root);
  ClassInfo.registerClassInfo({name: "NativeWriterFactory", type: Root, createFn() {calls.push("factory"); return new Root();}});
  const writer = new YamlWriter();
  writer.skipDefaults = false;
  assert.equal(parse(writer.WriteObjectToString(new Root())).value, 3);
  // Carbon creates and releases one regardless (IRootWriter.cpp:25-30, :220).
  assert.deepEqual(calls, ["factory", "release default"]);
});

test("native writer realizes the queried proxy and locks and releases supplied defaults", () =>
{
  const calls = [];
  class Root extends IRoot
  {
    value = 0;
    label = "source";
    Lock() {calls.push(this.label + " lock");}
    Unlock() {calls.push(this.label + " unlock");}
    GetObject() {calls.push("resident"); return this;}
  }
  meta.decorateField(Root, "value", type.int32);
  be.define({name: "NativeWriterProxy", inherit: [IRoot], interfaces: [IBlueObjectProxy], members: [[be.ATTR,"value",be.PERSIST]]})(Root);
  const root=new Root(),defaults=new Root(); defaults.label="defaults";
  const writer=new IRootWriter();
  writer._WriteMembers(root,defaults);
  assert.deepEqual(calls,["resident","defaults lock","defaults unlock"]);
});

test("CE-260 unsupported member writes Error and skips default release and later members", () =>
{
  const calls=[];
  class Root extends IRoot
  {
    unsupported={};
    later=8;
    Lock() {calls.push("lock");}
    Unlock() {calls.push("unlock");}
  }
  meta.decorateField(Root,"unsupported",type.unknown);
  meta.decorateField(Root,"later",type.int32);
  be.define({name:"NativeWriterUnsupported",inherit:[IRoot],members:[[be.ATTR,"unsupported",be.PERSIST],[be.ATTR,"later",be.PERSIST]]})(Root);
  assert.equal(ClassInfo.exposeToBlue(Root).memberTable[0].type, VARTYPE.INVALID);
  const root=new Root(),defaults=new Root();
  class Writer extends YamlWriter
  {
    skipDefaults=false;
    _WriteIRoot__DefaultInstance(value) {super._WriteIRoot__DefaultInstance(value,defaults);}
  }
  assert.deepEqual(parse(new Writer().WriteObjectToString(root)),{type:"NativeWriterUnsupported",unsupported:"Error"});
  assert.deepEqual(calls,["lock"],"the raw default pointer is not released at Carbon's early return");
});

test("native member tables visit a repeated persisted base name independently", () =>
{
  class Base extends IRoot {baseValue=2;}
  meta.decorateField(Base,"baseValue",type.int32);
  be.define({name:"NativeWriterBase",inherit:[IRoot],members:[[be.ATTR,"same",be.PERSIST,"baseValue"]]})(Base);
  class Child extends Base {childValue=4;}
  meta.decorateField(Child,"childValue",type.int32);
  be.define({name:"NativeWriterChild",inherit:[Base],chainTo:Base,members:[[be.ATTR,"same",be.PERSIST,"childValue"]]})(Child);
  class Writer extends IRootWriter
  {
    events=[];
    skipDefaults=false;
    _WriteMemberName(name) {this.events.push(name);}
    _WriteInt32(value) {this.events.push(value);}
  }
  const writer=new Writer();writer._WriteMembers(new Child(), null);
  assert.deepEqual(writer.events,["same",4,"same",2]);
});

test("packed native records use data-type codes, including full-width unsigned integers and vectors", () =>
{
  class Record { unsigned=0; vector=new Float32Array(4); }
  meta.decorateField(Record,"unsigned",meta.struct.UINT32_1(0));
  meta.decorateField(Record,"vector",meta.struct.FLOAT32_4(16));
  meta.struct.define({size:32})(Record);
  meta.define({name:"NativeWriterPackedRecord"})(Record);
  const list=new BlueStructureList(Record);
  list.Append(Object.assign(new Record(),{unsigned:0xffffffff,vector:Float32Array.of(1,2,3,4)}));
  class Root extends IRoot {}
  be.define({name:"NativeWriterPackedRoot",inherit:[IRoot]})(Root);
  class Writer extends YamlWriter
  {
    _WriteMembers() {this._WriteMemberName("packed");this._WriteStructureList(list);}
  }
  const values=parse(new Writer().WriteObjectToString(new Root())).packed;
  assert.deepEqual(values.structure,[["unsigned",T.UINT32_1,0],["vector",T.FLOAT32_4,16]]);
  assert.deepEqual(values.items,[[4294967295,[1,2,3,4]]]);
});

test("writer primitive obligations remain abstract", () =>
{
  const writer=new IRootWriter();
  assert.throws(()=>writer._WriteInt32(1));
  assert.throws(()=>writer.WriteObjectToStream({},{}));
});

test("typed math wrapper storage writes native member names instead of a flat float array", () =>
{
  class Root extends IRoot { matrix=new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]); }
  meta.decorateField(Root,"matrix",type.mat4.wrapped("TriMatrix"));
  be.define({name:"NativeWriterWrappedMath",inherit:[IRoot],members:[[be.ATTR,"matrix",be.PERSIST]]})(Root);
  const root=new Root();root.matrix[12]=5;
  assert.deepEqual(parse(new YamlWriter().WriteObjectToString(root)).matrix,{type:"TriMatrix",_41:5});
});
