import { getRegisteredClassName } from "../../npm/dist/global/blueexposure/className.js";
import test from "node:test";
import assert from "node:assert/strict";
import { blue } from "../../npm/dist/blue/index.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../npm/dist/blue/schema/types/index.js";
import { classRows } from "../support/classRows.js";
import { EDITFLAGS } from "../../npm/dist/global/consts/blue.js";
import { exposedInterfaces } from "../support/exposedInterfaces.js";
import { DictReader } from "../../npm/dist/blue/formats/graph/DictReader.js";
import { DictWriter } from "../../npm/dist/blue/formats/graph/DictWriter.js";
import { Tr2Sprite2dVertexBase } from "../../npm/dist/trinity/sprite2d/Tr2Sprite2dVertexBase.js";
import { Tr2Sprite2dVertex } from "../../npm/dist/trinity/sprite2d/Tr2Sprite2dVertex.js";
import { Tr2Sprite2dD3DVertex } from "../../npm/dist/trinity/sprite2d/Tr2Sprite2dD3DVertex.js";
import { Tr2Sprite2dPolygon } from "../../npm/dist/trinity/sprite2d/Tr2Sprite2dPolygon.js";
import { Tr2Sprite2dClipRect } from "../../npm/dist/trinity/sprite2d/Tr2Sprite2dClipRect.js";
const { fieldRow, rowsOf } = classRows(ClassInfo, carbonTypeOfEntry);

for(const Class of [Tr2Sprite2dVertexBase,Tr2Sprite2dVertex,Tr2Sprite2dD3DVertex])test(getRegisteredClassName(Class)+" loses inherited model helpers while retaining independent typed vertex storage",()=>{
 const a=blue.classes.CreateInstanceFromName(getRegisteredClassName(Class)),b=new Class();assert.equal(a.constructor,Class);assert.equal(Object.getPrototypeOf(Tr2Sprite2dVertexBase.prototype),Object.prototype);
 for(const key of ["SetValues","GetValues","Clone","OnEvent","Traverse","GetResources"])assert.equal(key in a,false);assert.equal("from" in Class,false);
 assert.deepEqual([...a.position],[0,0,0]);assert.deepEqual([...a.color],[1,1,1,1]);assert.deepEqual(a.texCoord.map(value=>[...value]),[[0,0],[0,0]]);
 for(const key of ["position","color"])assert.notEqual(a[key],b[key]);assert.notEqual(a.texCoord,b.texCoord);assert.notEqual(a.texCoord[0],a.texCoord[1]);assert.notEqual(a.texCoord[0],b.texCoord[0]);
 assert.ok(ArrayBuffer.isView(a.position));assert.ok(ArrayBuffer.isView(a.color));assert.ok(a.texCoord.every(ArrayBuffer.isView));
});

test("plain base has no native query and preserves its existing declaration adapter",()=>{
 assert.deepEqual([...exposedInterfaces(Tr2Sprite2dVertexBase)],[]);const fields=rowsOf(Tr2Sprite2dVertexBase);assert.deepEqual(fields.map(field=>field.name),["position","color","texCoord"]);assert.deepEqual(fields.map(field=>carbonTypeOfEntry(field).kind),["vec3","color","array"]);
 assert.equal(((fieldRow(Tr2Sprite2dVertexBase,"position").flags & EDITFLAGS.PERSIST) !== 0),true);
});

test("actual polygon consumer retains authored vertices and texture-coordinate methods",()=>{
 const polygon=new Tr2Sprite2dPolygon();polygon.AppendVertices([[1,2],[3,4]],[[1,0,0],[0,1,0],[10,20,1]],[1,0,0,1],[[0,0],[1,1]]);const vertex=polygon.vertices[0],position=vertex.position;assert.equal(vertex.constructor,Tr2Sprite2dVertex);assert.deepEqual([...position],[11,22,1]);/* Carbon positionTransform: third column is z, w = 1. */assert.deepEqual([...vertex.color],[1,0,0,1]);
 vertex.SetTexCoord(1,[0.5,0.75]);const uv=vertex.GetTexCoord(1);assert.deepEqual([...uv],[0.5,0.75]);uv[0]=9;assert.equal(vertex.texCoord[1][0],0.5);assert.throws(()=>vertex.SetTexCoord(2,[0,0]),RangeError);
 polygon.SetVertices([[5,6],[7,8]],null,[0,1,0,1]);assert.equal(polygon.vertices[0],vertex);assert.equal(vertex.position,position);assert.deepEqual([...position],[5,6,0]);assert.deepEqual([...vertex.color],[0,1,0,1]);
});
