import { prepareResourceFixture } from "../support/resourceFixtures.js";
import { Tr2Renderer } from "../../npm/dist/trinity/core/Tr2Renderer.js";
import assert from 'node:assert/strict';
import test from 'node:test';
import { blue, IInitialize, INotify } from '../../npm/dist/blue/index.js';
import { BeClasses, getRegisteredConstructor } from "../../npm/dist/blue/exposure/registry.js";
import {mat4} from '../../npm/dist/global/math/mat4.js';
import {TriBatchType} from '../../npm/dist/global/consts/graphics/index.js';
import { TriGeometryRes } from '../../npm/dist/trinity/resources/index.js';
import {EveSpherePin,EveSpherePinIndexTree,TriDevice, CjsTriDeviceResources,trinity,Tr2RenderContext_GetMainThreadRenderContext} from '../../npm/dist/trinity/index.js';
import {Tr2RenderContextALStub,ALResult} from '../../npm/dist/trinityal/index.js';
import {Tr2PickType} from '../../npm/dist/global/consts/graphics/tr2PickType.js';
import {SharedGeometryBuffer} from '../../npm/dist/trinity/core/mesh/TriGeometryResAllocations.js';
import {RawData} from '../../npm/dist/trinity/core/rawData/RawData.js';
import {StubResMan} from '../support/stubResMan.js';

const TRANSPARENT=TriBatchType.TRIBATCHTYPE_TRANSPARENT;
const point=(theta,phi)=>[Math.cos(theta)*Math.cos(phi),Math.sin(theta),-Math.cos(theta)*Math.sin(phi)];
const triangle=(theta,phi)=>[point(theta-0.025,phi-0.025),point(theta+0.025,phi-0.025),point(theta,phi+0.025)];
function near(actual,expected,epsilon=1e-5){assert.equal(actual.length,expected.length);actual.forEach((v,i)=>assert.ok(Math.abs(v-expected[i])<epsilon,`${i}: ${v} != ${expected[i]}`));}
function geometry(points=triangle(0,0),faces=points.map((_,i)=>i)) {
  const g=new TriGeometryRes();
  g.ReadCMFFile({meshes:[{decl:[{usage:'Position',usageIndex:0,type:'Float32',elementCount:3,offset:0}],
    vertex:{position:points.flat()},indices:[{faces}],areas:[{firstElement:0,elementCount:faces.length/3}]}]});
  prepareResourceFixture(g);return g;
}
function tree(g){const result=new EveSpherePinIndexTree(g);assert.equal(result.Initialize(),1);return result;}
function indices(index,p,r){const out={primitives:99,indices:[]};assert.equal(index.GetIndices(p,r,out),1);return out;}
function setup(t) {
  const context=Tr2RenderContext_GetMainThreadRenderContext(),prior=context.GetRenderContextAL(),manager=blue.resMan;
  const before=new Set(TriDevice.GetResourcesRegistered()),al=new Tr2RenderContextALStub();
  al.CreateDevice();al.BeginScene();context.SetRenderContextAL(al);Tr2Renderer.SetViewTransform(mat4.create());blue.resMan=new StubResMan();
  t.after(()=>{
    for(const resource of TriDevice.GetResourcesRegistered().filter(x=>!before.has(x))) {
      if(BeClasses.DynamicCast(resource,EveSpherePin))resource.Destruct();
      else {TriDevice.UnregisterResource(resource);}
    }
    SharedGeometryBuffer(context).ReleaseResources();context.SetRenderContextAL(prior);blue.resMan=manager;al.Destroy();
  });
  const draws=[],draw=al.DrawIndexedInstanced.bind(al);
  al.DrawIndexedInstanced=(...args)=>{draws.push(args);return draw(...args);};
  const shader={GetTechniqueIndex:()=>0,GetPassCount:()=>1,GetShaderTypeMask:()=>3,ApplyAllStateForPass(){}};
  const material={GetShaderStateInterface:()=>shader,IsGood:()=>true,ApplyMaterialDataForPass(){}};
  return {context,al,draws,material,manager:blue.resMan};
}
function pin(g=geometry()) {
  blue.resMan.resources.set('res:/sphere.gr2',g);
  const p=new EveSpherePin();p.geometryResPath='res:/sphere.gr2';p.centerNormal.set([1,0,0]);p.Initialize();p.UpdateSyncronous({});return p;
}
function collect(p,pod=null,type=TRANSPARENT){const batches=[];p.GetBatches({Commit:b=>batches.push(b)},type,pod);return batches;}

test('spherical index waits for geometry without changing caller outputs',()=>{
  const g=new TriGeometryRes(),index=new EveSpherePinIndexTree(g),out={primitives:9,indices:[7]};
  assert.equal(index.Initialize(),0);assert.equal(index.GetIndices([1,0,0],0.2,out),0);assert.deepEqual(out,{primitives:9,indices:[7]});
  g.ReadCMFFile(geometry().GetCMFData());prepareResourceFixture(g);assert.equal(index.Initialize(),1);assert.equal(index.IsInitialized(),1);
  // Every class registers its name, native helpers included.
  assert.equal(getRegisteredConstructor('EveSpherePinIndexTree'),EveSpherePinIndexTree);
});

test('native tree traversal orders faces left first and deduplicates overlapping leaves',()=>{
  const index=tree(geometry([...triangle(0,0.2),...triangle(0,-0.2)]));
  for(let i=0;i<2;i++) {
    const out=indices(index,[1,0,0],0.4);assert.equal(out.primitives,2);assert.deepEqual(out.indices,[3,4,5,0,1,2]);
    assert.equal(index.markedFaces.length,0);assert.ok(index.faces.every(f=>!f.flag));
  }
});

test('native candidate tail remains after Cartesian rejection',()=>{
  const index=tree(geometry([point(0.16,0.16),point(0.18,0.16),point(0.17,0.18)]));
  for(let i=0;i<2;i++) {
    const out=indices(index,point(0.02,0.02),0.001);assert.equal(out.primitives,0);assert.equal(out.indices.length,3);
  }
});

test('native seam insertion and strict upper pole boundary remain asymmetric',()=>{
  // EveSpherePinIndexTree.cpp:325-330 inserts only the positive seam segment.
  const index=tree(geometry([point(-0.05,3.13),point(0.05,-3.13),point(0,3.13)]));
  assert.equal(indices(index,point(0,3.12),0.001).primitives,1);
  assert.equal(indices(index,point(0,-3.12),0.001).primitives,0);
  assert.equal(indices(tree(geometry([[0,1,0],[0,1,0],[0,1,0]])),[0,1,0],0.3).primitives,0);
});

test('pole queries span longitude but still filter Cartesian distance',()=>{
  const index=tree(geometry([...triangle(1.4,2),...triangle(-1.4,-2)]));
  assert.deepEqual(indices(index,[0,1,0],0.3).indices.slice(0,3),[0,1,2]);
  assert.deepEqual(indices(index,[0,-1,0],0.3).indices.slice(0,3),[3,4,5]);
});

test('index source uses LOD zero and truncates native output to uint16',()=>{
  const g=geometry(),mesh=g.GetCMFData().meshes[0];
  const positions=new Float32Array(65539*3);positions.set(triangle(0,0).flat(),65536*3);
  mesh.lods=[{vertex:{position:positions},indices:[{faces:[65536,65537,65538]}]}];
  mesh.vertex.position=triangle(0,Math.PI).flat();
  const out=indices(tree(g),[1,0,0],0.2);assert.equal(out.primitives,1);assert.deepEqual(out.indices.slice(0,3),[0,1,2]);
});

test('pin hydration and per-member notifications apply every changed native branch once',t=>{
  const {manager}=setup(t);const g=geometry();manager.resources.set('res:/sphere.gr2',g);
  const p=EveSpherePin.from({geometryResPath:'res:/sphere.gr2',pinEffectResPath:'res:/initial.fx',centerNormal:[1,0,0]});
  assert.equal(BeClasses.DynamicCast(p,IInitialize),p);assert.equal(BeClasses.DynamicCast(p,INotify),p);assert.equal(p._geometryResource,g);
  assert.equal(manager.requests.some(r=>r.path==='res:/initial.fx'),false,'native Initialize does not apply effect path');
  const notify=t.mock.method(p,'OnModified'),effect=t.mock.method(p.pinEffect,'SetEffectPathName');
  p.SetValues({geometryResPath:'res:/other.gr2',pinEffectResPath:'res:/other.fx',centerNormal:[0,1,0],pinRadius:0.4,pinColor:[0.2,0.3,0.4,0.5]});
  // SetValues tells the changed NOTIFY members in one batch, by JavaScript key.
  assert.deepEqual(notify.mock.calls.map(call=>call.arguments[0]),[['geometryResPath','pinEffectResPath','centerNormal','pinRadius','pinColor']]);assert.equal(effect.mock.callCount(),1);assert.equal(p._geometryResource,manager.resources.get('res:/other.gr2'));
  near(p.boundingSphere,[0,1,0,0.4]);assert.equal(p._rebuildIndices,1);near(p.pinColor,[0.2,0.3,0.4,0.5]);
  p._rebuildIndices=0;p.SetValues({pinRadius:0.7});near(p.boundingSphere,[0,1,0,0.7]);assert.equal(p._rebuildIndices,0);
});

test('pins share source indexes and publish before advancing curves in seconds',t=>{
  setup(t);const g=geometry(),a=pin(g),b=pin(g);assert.equal(a._tree,b._tree);assert.equal(a.primitiveCount,1);assert.equal(a._rebuildIndices,0);
  const order=[];a.curveSets=[{Update:seconds=>{order.push(seconds);assert.equal(a._indexBuffer.IsValid(),true);}}];
  t.mock.method(a,'UpdateSyncronous',()=>order.push('sync'));a.Update({GetTime:()=>25000000});assert.deepEqual(order,['sync',2.5]);
  a.geometryResPath='res:/replacement.gr2';a.OnModified('geometryResPath');assert.equal(a._tree,null);assert.notEqual(a._geometryResource,g);
});

test('selected sphere triangles submit through AL with separate native VS and PS registers',t=>{
  const {context,draws,material}=setup(t),p=pin();p.pinEffect=material;p.pickEffect=material;p.PrepareResources();
  const pod=p.GetPerObjectData({Alloc:name=>RawData.create(name)});assert.equal(pod.GetData().byteLength,160);
  const bindings=[],bind=context.SetConstants.bind(context);
  t.mock.method(context,'SetConstants',(buffer,stage,register)=>{bindings.push({buffer,stage,register});return bind(buffer,stage,register);});
  const batches=collect(p,pod);assert.equal(batches.length,1);assert.equal(batches[0].indexBuffer,p._indexBuffer);
  context.RenderBatches({IsChainedByEffect:()=>false,GetBatches:()=>batches});assert.equal(draws.length,1);assert.deepEqual(draws[0].slice(0,3),[3,1,0]);
  assert.ok(bindings.some(b=>b.stage===0&&b.register===3));assert.ok(bindings.some(b=>b.stage===1&&b.register===4));
  assert.equal(collect(p,null,TriBatchType.TRIBATCHTYPE_OPAQUE).length,0);
  assert.equal(collect(p,null,TriBatchType.TRIBATCHTYPE_PICKING).length,1);p.enablePicking=false;assert.equal(collect(p,null,TriBatchType.TRIBATCHTYPE_PICKING).length,0);
  const picked=[];p.GetPickingBatches({Commit:b=>picked.push(b)},Tr2PickType.PICK_TYPE_PICKING|Tr2PickType.PICK_TYPE_TRANSPARENT);assert.equal(picked.length,1);
  p.display=false;const list=[];p.GetRenderables(list);assert.deepEqual(list,[]);assert.equal(collect(p).length,1,'native display gate belongs to collection');
});

test('empty index selections and failed allocations stay dirty until a successful retry',t=>{
  setup(t);const p=pin();assert.equal(p._indexBuffer.IsValid(),true);
  p.centerNormal.set([-1,0,0]);p.OnModified('centerNormal');p.UpdateSyncronous({});assert.equal(p.primitiveCount,0);assert.equal(p._indexBuffer.IsValid(),false);assert.equal(p._rebuildIndices,1);
  p.centerNormal.set([1,0,0]);const failed=t.mock.method(p._indexBuffer,'Create',()=>ALResult.E_FAIL);
  p.UpdateSyncronous({});assert.equal(p._rebuildIndices,1);assert.equal(p._indexBuffer.IsValid(),false);failed.mock.restore();
  p.UpdateSyncronous({});assert.equal(p._rebuildIndices,0);assert.equal(p._indexBuffer.IsValid(),true);
  p.ReleaseResources();assert.equal(p._indexBuffer.IsValid(),false);p._OnPrepareResources();assert.equal(p._rebuildIndices,1);
});

test('idle pin indices recover on the same handle through batch use and update',t=>{
  const {context,draws,material}=setup(t);
  const resources=TriDevice.resources._resourcesRegistered,generations=TriDevice.resources._registeredGenerations,activeTime=TriDevice.activeTime;
  TriDevice.resources._resourcesRegistered=[];TriDevice.resources._registeredGenerations=[];TriDevice.activeTime=1000*10000000;
  t.after(()=>{TriDevice.resources._resourcesRegistered=resources;TriDevice.resources._registeredGenerations=generations;TriDevice.activeTime=activeTime;});
  t.mock.method(Tr2Renderer,'IsResourceCreationAllowed',()=>true);
  const device=new TriDevice(),p=pin();p.pinEffect=material;
  assert.equal(collect(p).length,0);TriDevice.resources._PreparePendingResources();p.UpdateSyncronous({});
  assert.equal(collect(p).length,1);
  const buffer=p._indexBuffer,destroy=t.mock.method(buffer.TrinityALImpl_GetObject(),'Destroy'),tree=p._tree;
  TriDevice.activeTime+=(CjsTriDeviceResources.resourceIdleRule+1)*10000000;
  TriDevice.resources.PurgeInactive();TriDevice.resources.PurgeInactive();p.ReleaseResources();
  assert.equal(buffer.IsValid(),false);assert.equal(destroy.mock.callCount(),1);
  assert.equal(collect(p).length,0);TriDevice.resources._PreparePendingResources();p.UpdateSyncronous({});
  const batches=collect(p);assert.equal(batches.length,1);assert.equal(p._indexBuffer,buffer);assert.equal(buffer.IsValid(),true);
  assert.equal(p._tree,tree);assert.equal(p.primitiveCount,1);assert.equal(p._rebuildIndices,0);
  context.RenderBatches({IsChainedByEffect:()=>false,GetBatches:()=>batches});assert.deepEqual(draws.at(-1).slice(0,3),[3,1,0]);
  p.Destruct();p.Destruct();
});

test('visibility places pins without frustum culling and bounds remain local',t=>{
  setup(t);const p=pin();p.translation.set([1,2,3]);p.scaling.set([2,3,4]);
  const parent=mat4.fromRotationTranslation(mat4.create(),[0,0,Math.SQRT1_2,Math.SQRT1_2],[10,20,30]);
  p.UpdateVisibility({GetFrustum:()=>({IsSphereVisible(){throw Error('native does not cull');}})},parent);
  near(p.worldTransform.slice(12,15),[8,21,33]);const sphere=new Float32Array(4);assert.equal(p.GetBoundingSphere(sphere),true);near(sphere,[1,0,0,0.2]);
  Tr2Renderer.SetViewTransform(mat4.fromTranslation(mat4.create(),[-8,-23,-30]));assert.ok(Math.abs(p.GetSortValue()-3)<1e-5);
  const queried=mat4.create();p.GetLocalToWorldTransform(queried);near(queried,mat4.create());assert.equal(p.GetLocalBoundingBox([],[]),false);
  assert.equal(p.GetPerObjectData({Alloc:()=>null}),null);
});

test('final pin destruction releases every effect, ends its index buffer and registration, and drops its geometry',t=>{
  setup(t);const p=pin(),created=[p.pinEffect,p.pickEffect],calls=created.map(e=>t.mock.method(e,'Destruct'));
  p.IsGood();assert.equal(p._indexBuffer.IsValid(),true);assert.ok(p._geometryResource);
  const assigned={Destruct(){throw Error('assigned effect destroyed');}};p.pinEffect=assigned;p.Destruct();p.Destruct();
  calls.forEach(c=>assert.equal(c.mock.callCount(),0));assert.equal(p.pinEffect,null);assert.equal(p.pickEffect,null);
  assert.equal(p._geometryResource,null);assert.equal(p._indexBuffer.IsValid(),false);assert.equal(TriDevice.GetResourcesRegistered().includes(p),false);
});
