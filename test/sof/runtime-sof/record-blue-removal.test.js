import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import { IRoot as ExposureRoot } from "../../../npm/dist/blue/exposure/IRoot.js";
import assert from "node:assert/strict";
import test from "node:test";
import { CjsSchema } from "../../../npm/dist/blue/schema/index.js";
import { getRegisteredClassName } from "../../../npm/dist/global/blueexposure/className.js";
import { blue, ICustomPersist, IInitialize, INotify, DictReader, DictWriter, Copier, GetResources } from "../../../npm/dist/blue/index.js";
import { mappedInterfaces } from "../../../npm/dist/blue/compose/interface.js";
import { EveSOFDataGenericString as StringRecord } from "../../../npm/dist/sof/generic/EveSOFDataGenericString.js";
import { EveSOFDataTexture as Texture } from "../../../npm/dist/sof/shared/EveSOFDataTexture.js";
import { EveSOFDataDecalIndexBuffer as Indices } from "../../../npm/dist/sof/shared/EveSOFDataDecalIndexBuffer.js";
import { EveSOFDataGenericShader } from "../../../npm/dist/sof/generic/EveSOFDataGenericShader.js";
import { EveSOFDataGeneric } from "../../../npm/dist/sof/generic/EveSOFDataGeneric.js";
import { EveSOFData } from "../../../npm/dist/sof/EveSOFData.js";
import { EveSOFDataMgr } from "../../../npm/dist/sof/EveSOFDataMgr.js";
import { EveSOFDataLogo } from "../../../npm/dist/sof/shared/EveSOFDataLogo.js";
import { EveSOFDataHullDecalSetItem } from "../../../npm/dist/sof/hull/EveSOFDataHullDecalSetItem.js";
import { ClassInfo } from "../../../npm/dist/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../../npm/dist/blue/schema/types/index.js";
import { EDITFLAGS } from "../../../npm/dist/global/consts/blue.js";
import { GraphMemberFlags } from "../../../npm/dist/global/blueexposure/graphTypes.js";
import { classRows } from "../../support/classRows.js";
const { memberRows } = classRows(ClassInfo, carbonTypeOfEntry);

test("SOF records construct without model APIs and expose only their native query tables", () =>
{
  for(const [Class,Base,table] of [[StringRecord,ExposureRoot,[StringRecord]],[Texture,ExposureRoot,[Texture]],[Indices,ICustomPersist,[Indices,ICustomPersist]]])
  {
    const record=blue.classes.CreateInstanceFromName(getRegisteredClassName(Class));
    assert.equal(record.constructor,Class);
    assert.equal(Object.getPrototypeOf(Class.prototype),Base.prototype);
    for(const name of ["GetValues","SetValues","Copy","Clone","OnEvent","__state"])assert.equal(name in record,false);
    assert.equal("from" in Class,false);
    assert.deepEqual([...mappedInterfaces(Class)],table.length ? [ExposureRoot, ...table] : []);
    assert.equal(CjsGraph.cast(record,IInitialize),null);assert.equal(CjsGraph.cast(record,INotify),null);
    assert.deepEqual(GetResources(record, []),[]);
  }
  assert.equal(CjsGraph.cast(new Indices(),ICustomPersist).constructor,Indices);
});

test("native stored member order and flags retain existing typed index transport", () =>
{
  const string=memberRows(StringRecord),texture=memberRows(Texture),indices=memberRows(Indices);
  assert.deepEqual(string.map(field=>[field.name,carbonTypeOfEntry(field).kind]),[["str","string"]]);
  assert.deepEqual(texture.map(field=>[field.name,carbonTypeOfEntry(field).kind]),[["resFilePath","path"],["name","string"]]);
  for(const field of [...string,...texture])assert.equal(field.flags&(EDITFLAGS.MODMASK|EDITFLAGS.SERMASK),EDITFLAGS.READWRITE|EDITFLAGS.PERSIST);
  assert.deepEqual(indices.map(field=>field.name),["indexBuffer"]);
  assert.equal(indices[0].flags&(EDITFLAGS.MODMASK|EDITFLAGS.SERMASK),EDITFLAGS.PERSISTONLY);
  // A binary block (BINARYBLOCK) of its typed array.
  assert.equal((indices[0].flags&GraphMemberFlags.BINARY)!==0,true);assert.equal(indices[0].ctor,Uint32Array);
  assert.equal(new StringRecord().str,"");assert.equal(new Texture().resFilePath,"");
  assert.notEqual(new Indices().indexBuffer,new Indices().indexBuffer);
});

test("the values door reads all three model-free record declarations", () =>
{
  const string=new StringRecord(),texture=new Texture(),indices=new Indices();
  CjsGraph.set(string, {str:"Material1"});
  CjsGraph.set(texture, {name:"AlbedoMap",resFilePath:"res:/hull.dds"});
  // indexBuffer is a binary block: DictReader refuses one (DictReader.cpp:718-721).
  assert.throws(()=>CjsGraph.set(indices, {indexBuffer:[0,1,70000,4294967295]}),/DictReader does not support binary blocks/);
  for(const index of [0,1,70000,4294967295])indices.AddIndex(index);
  assert.equal(string.str,"Material1");assert.deepEqual(texture.Assign(),{AlbedoMap:"res:/hull.dds"});
  assert.ok(indices.indexBuffer instanceof Uint32Array);assert.deepEqual(indices.GetIndices(),[0,1,70000,4294967295]);
  const values=new DictWriter().WriteObject(indices,{}, {persistOnly:true});
  assert.equal(Object.hasOwn(values,"indexBuffer"),false,"a values bag carries no binary block");
});

test("declared reader refuses the index binary block, and the Blue Copier never copies it", () =>
{
  assert.throws(()=>new DictReader({declarations:true}).CreateObject({_type:"EveSOFDataDecalIndexBuffer",indexBuffer:[0,70000,4294967295]}),/DictReader does not support binary blocks/);
  const source=new DictReader({declarations:true}).CreateObject({_type:"EveSOFDataDecalIndexBuffer"});
  for(const index of [0,70000,4294967295])source.AddIndex(index);
  // BINARYBLOCK's member size is 0, so Copier.cpp:173-176 always skips it.
  const copy=new Copier().CloneTo(source);
  assert.equal(copy.constructor,Indices);assert.notEqual(copy.indexBuffer,source.indexBuffer);
  assert.deepEqual(copy.GetIndices(),[]);
  copy.AddIndex(9);assert.equal(source.indexBuffer.length,3);
  const texture=new DictReader({declarations:true}).CreateObject({_type:"EveSOFDataTexture",name:"A",resFilePath:"res:/a.dds"});
  assert.deepEqual(new Copier().CloneTo(texture).Assign(),{A:"res:/a.dds"});
});

test("Blue shader copy and values preserve model-free string and texture children", () =>
{
  const string=new StringRecord();string.str="Paint";
  const texture=new Texture();texture.name="AlbedoMap";texture.resFilePath="res:/a.dds";
  const shader=new EveSOFDataGenericShader();shader.parameters.push(string);shader.defaultTextures.push(texture);
  assert.equal(shader.HasUsage("Paint"),true);
  assert.deepEqual(shader.AssignTextures({}),{AlbedoMap:"res:/a.dds"});
  const copy=new EveSOFDataGenericShader();new Copier().CopyTo(shader,copy);
  assert.equal(copy.parameters[0].constructor,StringRecord);assert.notEqual(copy.parameters[0],string);
  assert.equal(copy.defaultTextures[0].constructor,Texture);assert.notEqual(copy.defaultTextures[0],texture);
  const values=new DictWriter().WriteObject(copy,{}, {refs:true,forceTypeTags:true});
  assert.equal(values.parameters[0].str,"Paint");assert.equal(values.defaultTextures[0].resFilePath,"res:/a.dds");
});

test("existing decal owner schema copy and export keep model-free index records, without their binary blocks", () =>
{
  const buffer=new Indices();buffer.AddIndex(70000);buffer.AddIndex(1);
  const owner=new EveSOFDataHullDecalSetItem();owner.indexBuffers.push(buffer);
  const copy=new EveSOFDataHullDecalSetItem();CjsGraph.set(copy, CjsGraph.get(owner, { full: true, persistOnly: false }));
  assert.equal(copy.indexBuffers[0].constructor,Indices);
  assert.notEqual(copy.indexBuffers[0],buffer);
  assert.deepEqual(copy.indexBuffers[0].GetIndices(),[],"the Copier never copies a binary block");
  const values=CjsGraph.get(owner, { full: true, persistOnly: false, refs:true, forceTypeTags:true });
  assert.equal(values.indexBuffers[0]._type,"EveSOFDataDecalIndexBuffer");
  assert.equal(Object.hasOwn(values.indexBuffers[0],"indexBuffer"),false);
});

test("SOF texture composition reuses records and catalog projection accepts model-free strings", () =>
{
  const base=new Texture();base.name="AlbedoMap";base.resFilePath="res:/base.dds";
  const override=new Texture();override.name="AlbedoMap";override.resFilePath="res:/override.dds";
  const logo=new EveSOFDataLogo();logo.textures.push(base);
  const overrides=new EveSOFDataLogo();overrides.textures.push(override);
  const output=EveSOFDataLogo.combine(logo,overrides);
  const reused=output.textures[0];
  EveSOFDataLogo.combine(logo,null,output);
  assert.equal(output.textures[0],reused);assert.deepEqual(output.Assign(),{textures:{AlbedoMap:"res:/base.dds"}});
  const prefix=new StringRecord();prefix.str="Material1";
  const data=new EveSOFData();data.generic=new EveSOFDataGeneric();data.generic.materialPrefixes.push(prefix);
  const manager=new EveSOFDataMgr();assert.equal(manager.SetData(data),true);
  assert.deepEqual(manager.GetGenericData().materialPrefixes,["Material1"]);
});

test("decal custom persistence methods preserve their established JavaScript buffer contract", () =>
{
  const record=new Indices(),storage=record.AllocateReadBuffer("indexBuffer",16);
  storage.set([7,8,70000,10]);
  const view=record.GetWriteBufferAndSize("indexBuffer");assert.equal(view.buffer,storage);assert.equal(view.byteSize,16);
  record.SetBufferAndSize("indexBuffer",new Uint32Array([99]),8);
  assert.deepEqual(record.GetIndices(),[7,8]);
  record.ReleaseWriteBuffer();assert.deepEqual(record.GetIndices(),[7,8]);
  const copied=record.GetIndices();copied[0]=99;assert.equal(record.indexBuffer[0],7);
});
