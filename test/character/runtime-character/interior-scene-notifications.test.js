import { BeClasses } from "../../../npm/dist/blue/exposure/registry.js";
import assert from 'node:assert/strict';
import test from 'node:test';
import { blue, INotify, IInitialize } from '../../../npm/dist/blue/index.js';
import {Tr2InteriorLightSource,Tr2InteriorScene} from '../../../npm/dist/character/index.js';
import {Tr2Effect,Tr2RenderContext,Tr2RenderContext_GetMainThreadRenderContext,Tr2VariableStore} from '../../../npm/dist/trinity/index.js';
import {Tr2RenderContextALStub} from '../../../npm/dist/trinityal/index.js';
import {PixelFormat,Tr2GpuUsage} from '../../../npm/dist/trinityal/consts/index.js';
import {StubResMan} from '../../support/stubResMan.js';

function setup(t) {
  const context=Tr2RenderContext_GetMainThreadRenderContext(),oldAL=context.GetRenderContextAL(),oldManager=blue.resMan;
  const al=new Tr2RenderContextALStub();al.CreateDevice();context.SetRenderContextAL(al);blue.resMan=new StubResMan();
  const scenes=[];t.after(()=>{for(const scene of scenes)scene.Destruct();context.SetRenderContextAL(oldAL);blue.resMan=oldManager;al.Destroy();});
  return {context,al,manager:blue.resMan,scene:()=>{const scene=new Tr2InteriorScene();scenes.push(scene);return scene;}};
}

// lights is Be::READ (Tr2InteriorScene_Blue.cpp:336): fill the scene's own list, never replace it.
function fillLights(s,count){s.lights.ReplaceItems(Array.from({length:count},()=>Tr2InteriorLightSource.from({})));}

test('interior scene initialization acquires cubemap and native white shadows and preserves the assigned effect',t=>{
  const {scene,manager}=setup(t),s=scene(),effect=new Tr2Effect();s.backgroundCubemapPath='res:/environment.dds';s.backgroundEffect=effect;
  assert.equal(BeClasses.DynamicCast(s,IInitialize),s);assert.equal(BeClasses.DynamicCast(s,INotify),s);assert.equal(s.Initialize(),true);
  assert.equal(s.backgroundCubemapRes,manager.resources.get('res:/environment.dds'));
  // Carbon requests by path alone; the extension picks the factory (Tr2InteriorScene.cpp:181,1399).
  assert.equal(manager.requests[0].path,'res:/environment.dds');assert.equal(s.backgroundEffect,effect);
  assert.equal(s._whiteTexture,manager.resources.get('res:/texture/global/white.dds'));
  assert.equal(manager.requests[1].path,'res:/texture/global/white.dds');
  // Carbon's constructor also takes the noise texture RenderShadows registers (cpp:178-179).
  assert.equal(manager.requests[2].path,'res:/texture/global/noise.png');
  for(let i=0;i<4;i++)assert.equal(Tr2VariableStore.globalStore().FindVariable(`SpotlightShadow${i}`).GetValue(),s._whiteTexture);
  assert.equal(s.lightRenderTargets.length,0);assert.equal(s._lightDepthStencil,null);
  s.SetValues({backgroundCubemapPath:''});assert.equal(s.backgroundCubemapRes,null);assert.equal(manager.requests.length,3);
});

// A frame always has a viewport; the stub context starts without one.
function frame(context){context.GetEffectStateManager().SetViewport({x:0,y:0,width:64,height:64,minZ:0,maxZ:1});}

test('background, count and size edits notify per member, and size and count rebuild once, at the next shadow pass',t=>{
  const {scene,context,manager}=setup(t),s=scene();fillLights(s,3);s.Initialize();frame(context);
  const notify=t.mock.method(s,'OnModified'),setupMaps=t.mock.method(s,'SetupShadowMaps'),create=t.mock.method(context,'CreateTexture');
  // shadowCount and shadowSize are not persisted, so the values door does not carry them: set and notified directly.
  s.SetValues({backgroundCubemapPath:'res:/sky.dds'});s.shadowCount=2;s.shadowSize=64;s.OnModified(['shadowCount','shadowSize']);
  assert.deepEqual(notify.mock.calls.flatMap(call=>call.arguments[0]),['backgroundCubemapPath','shadowCount','shadowSize']);
  // OnModified only marks the maps dirty (Tr2InteriorScene.cpp:216-219); RenderShadows rebuilds them (cpp:716-719).
  assert.equal(setupMaps.mock.callCount(),0);assert.equal(s._shadowMapsDirty,true);assert.equal(s.lightRenderTargets.length,0);
  s._RenderShadows(context);
  // One setup at the final count and size: two targets and a depth surface.
  assert.equal(setupMaps.mock.callCount(),1);assert.equal(create.mock.callCount(),3);assert.equal(s._shadowMapsDirty,false);
  assert.equal(s.backgroundCubemapRes,manager.resources.get('res:/sky.dds'));assert.equal(s.lightRenderTargets.length,2);
  for(const target of s.lightRenderTargets) {
    assert.equal(target.IsValid(),true);assert.equal(target.GetWidth(),64);assert.equal(target.GetHeight(),64);
    assert.equal(target.name,'ShadowMap');assert.equal(target.format,PixelFormat.PIXEL_FORMAT_R32_FLOAT);assert.equal(target.mipCount,1);
    assert.equal(target.multiSampleType,1);assert.ok(target.GetTexture().GetGpuUsage()&Tr2GpuUsage.RENDER_TARGET);
  }
  assert.equal(s._lightDepthStencil.IsValid(),true);assert.equal(s._lightDepthStencil.GetWidth(),64);
  assert.equal(s._lightDepthStencil.GetTexture().GetFormat(),PixelFormat.PIXEL_FORMAT_D32_FLOAT);
  const depthCall=create.mock.calls.at(-1).arguments;
  assert.equal(depthCall[1].msaa.samples,1,'shared MSAA description normalizes native zero to one sample');
  s.shadowCount=2;s.shadowSize=64;assert.equal(s._shadowMapsDirty,false);
  s._RenderShadows(context);assert.equal(setupMaps.mock.callCount(),1,'a clean pass does not rebuild');
});

test('a lights list change marks the shadow maps dirty without rebuilding them',t=>{
  const {scene}=setup(t),s=scene();s.shadowSize=16;s.SetupShadowMaps();assert.equal(s._shadowMapsDirty,false);
  const setupMaps=t.mock.method(s,'SetupShadowMaps');
  const light=Tr2InteriorLightSource.from({}),other=Tr2InteriorLightSource.from({});
  // The Blue-list observer (cpp:226-230).
  s.lights.Append(light);assert.equal(s._shadowMapsDirty,true);s._shadowMapsDirty=false;
  s.lights.Remove(0);assert.equal(s._shadowMapsDirty,true);s._shadowMapsDirty=false;
  // AddLightSource marks them even for a light already present (cpp:948-953); RemoveLightSource marks them (cpp:983).
  s.AddLightSource(other);assert.equal(s._shadowMapsDirty,true);s._shadowMapsDirty=false;
  s.AddLightSource(other);assert.equal(s._shadowMapsDirty,true);s._shadowMapsDirty=false;
  s.RemoveLightSource(other);assert.equal(s._shadowMapsDirty,true);
  assert.equal(setupMaps.mock.callCount(),0);
  setupMaps.mock.restore();s.SetupShadowMaps();assert.equal(s._shadowMapsDirty,false,'SetupShadowMaps clears the flag (cpp:658)');
});

test('shadow allocation follows list length and count even when shadow rendering is disabled',t=>{
  const {scene}=setup(t),s=scene();s.shadowSize=32;s.shadowCount=7;fillLights(s,2);s.renderShadows=false;
  s.SetupShadowMaps();assert.equal(s.lightRenderTargets.length,2);
  // The scene does not exclude its shadow targets from the idle sweep; a missing surface skips that light's draw.
  assert.ok(s.lightRenderTargets.every(target=>target._neverPurge!==true)&&s._lightDepthStencil._neverPurge!==true);
  const oldTargets=s.lightRenderTargets.slice(),oldDepth=s._lightDepthStencil;
  s.shadowCount=0;s.OnModified('shadowCount');assert.equal(s._shadowMapsDirty,true);assert.equal(s.lightRenderTargets.length,2);
  // RenderShadows returns before its rebuild while shadows are off (cpp:711-719).
  s._RenderShadows(Tr2RenderContext_GetMainThreadRenderContext());assert.equal(s._shadowMapsDirty,true);assert.equal(s.lightRenderTargets.length,2);
  s.SetupShadowMaps();assert.equal(s.lightRenderTargets.length,0);
  assert.ok(oldTargets.every(target=>!target.IsValid()));
  assert.equal(s._lightDepthStencil,oldDepth,'a depth surface of the same width is kept (cpp:671-679)');
  assert.equal(s._lightDepthStencil.IsValid(),true,'zero targets still owns a depth surface');
  s.lights.Clear();s.shadowCount=4;s.SetupShadowMaps();assert.equal(s.lightRenderTargets.length,0);assert.equal(s._lightDepthStencil.IsValid(),true);
});

test('unrelated native notified members do not recreate shadow targets',t=>{
  const {scene}=setup(t),s=scene();s.shadowSize=32;fillLights(s,1);s.SetupShadowMaps();
  const target=s.lightRenderTargets[0],depth=s._lightDepthStencil,setupMaps=t.mock.method(s,'SetupShadowMaps');
  // Not persisted, so set and notified directly rather than through the values door.
  s.renderShadows=false;s.optimizeShadows=false;s.debugRenderShadowMaps=true;s.visualizeMethod=1;
  s.OnModified(['renderShadows','optimizeShadows','debugRenderShadowMaps','visualizeMethod']);
  assert.equal(setupMaps.mock.callCount(),0);assert.equal(s._shadowMapsDirty,false);assert.equal(s.lightRenderTargets[0],target);assert.equal(s._lightDepthStencil,depth);
});

// Mocks each wrapper's AL surface Destroy, so a test can count how often each one is let go.
function watch(t,s){
  const watched=new Map();
  for(const target of s.lightRenderTargets)watched.set(target,t.mock.method(target.GetRenderTarget(),'Destroy'));
  watched.set(s._lightDepthStencil,t.mock.method(s._lightDepthStencil.GetDepthStencil(),'Destroy'));
  return watched;
}

test('a rebuild at the same size and count keeps every target and the depth surface; final destruction releases them once',t=>{
  const {scene}=setup(t),s=scene();s.shadowSize=32;fillLights(s,1);s.SetupShadowMaps();
  const target=s.lightRenderTargets[0],depth=s._lightDepthStencil,watched=watch(t,s);
  s.SetupShadowMaps();
  assert.equal(s.lightRenderTargets[0],target);assert.equal(s._lightDepthStencil,depth);
  for(const destroy of watched.values())assert.equal(destroy.mock.callCount(),0);
  const targets=s.lightRenderTargets;
  s.Destruct();s.Destruct();
  for(const destroy of watched.values())assert.equal(destroy.mock.callCount(),1);
  assert.equal(target.IsValid(),false);assert.equal(depth.IsValid(),false);assert.equal(targets.length,0);assert.equal(s._lightDepthStencil,null);
});

test('a higher count keeps the existing targets and creates only the missing ones (cpp:693-700)',t=>{
  const {scene,context}=setup(t),s=scene();s.shadowSize=32;s.shadowCount=2;fillLights(s,4);s.SetupShadowMaps();
  const kept=s.lightRenderTargets.slice(),depth=s._lightDepthStencil,watched=watch(t,s),create=t.mock.method(context,'CreateTexture');
  s.shadowCount=4;s.SetupShadowMaps();
  assert.equal(s.lightRenderTargets.length,4);assert.equal(s.lightRenderTargets[0],kept[0]);assert.equal(s.lightRenderTargets[1],kept[1]);
  assert.ok(!kept.includes(s.lightRenderTargets[2])&&!kept.includes(s.lightRenderTargets[3]));
  assert.equal(create.mock.callCount(),2,'two new targets, no new depth surface');assert.equal(s._lightDepthStencil,depth);
  for(const destroy of watched.values())assert.equal(destroy.mock.callCount(),0);
  for(const target of s.lightRenderTargets){assert.equal(target.IsValid(),true);assert.equal(target.GetWidth(),32);assert.equal(target.name,'ShadowMap');}
  // More lights than the count still stop at the count (cpp:661-665).
  s.shadowCount=9;s.SetupShadowMaps();assert.equal(s.lightRenderTargets.length,4);assert.equal(create.mock.callCount(),2);
});

test('a lower count lets every target go once and recreates the count: BlueList Remove(-1) clears (Carbon quirk, reproduced)',t=>{
  const {scene,context}=setup(t),s=scene();s.shadowSize=32;s.shadowCount=3;fillLights(s,3);s.SetupShadowMaps();
  const old=s.lightRenderTargets.slice(),depth=s._lightDepthStencil,watched=watch(t,s),create=t.mock.method(context,'CreateTexture');
  // cpp:689-692 trims with Remove( -1 ), which empties the list (BlueListUtil.h:621-641); cpp:693-700 tops it up.
  s.shadowCount=2;s.SetupShadowMaps();
  assert.equal(s.lightRenderTargets.length,2);assert.ok(s.lightRenderTargets.every(target=>!old.includes(target)));
  for(const target of old)assert.equal(watched.get(target).mock.callCount(),1);
  assert.equal(create.mock.callCount(),2);assert.equal(s._lightDepthStencil,depth);assert.equal(watched.get(depth).mock.callCount(),0);
  assert.ok(s.lightRenderTargets.every(target=>target.IsValid()));
  // The released wrappers stay released: final destruction touches only the live ones.
  s.Destruct();for(const target of old)assert.equal(watched.get(target).mock.callCount(),1);
});

test('a size change lets every target and the depth surface go once and recreates them at the new size',t=>{
  const {scene,context}=setup(t),s=scene();s.shadowSize=32;s.shadowCount=2;fillLights(s,2);s.SetupShadowMaps();
  const old=s.lightRenderTargets.slice(),depth=s._lightDepthStencil,watched=watch(t,s),create=t.mock.method(context,'CreateTexture');
  s.shadowSize=64;s.SetupShadowMaps();
  assert.equal(s.lightRenderTargets.length,2);assert.ok(s.lightRenderTargets.every(target=>!old.includes(target)&&target.GetWidth()===64));
  assert.notEqual(s._lightDepthStencil,depth);assert.equal(s._lightDepthStencil.GetWidth(),64);assert.equal(create.mock.callCount(),3);
  for(const destroy of watched.values())assert.equal(destroy.mock.callCount(),1);
  // A size of zero or less builds at 1 (cpp:660).
  s.shadowSize=0;s.SetupShadowMaps();assert.equal(s._lightDepthStencil.GetWidth(),1);assert.ok(s.lightRenderTargets.every(target=>target.GetWidth()===1));
});

test('allocation failures leave invalid wrappers and the next rebuild can recover',t=>{
  const {scene,context}=setup(t),s=scene();s.shadowSize=32;fillLights(s,1);
  const fail=t.mock.method(context,'CreateTexture',()=>null);s.SetupShadowMaps();
  assert.equal(s.lightRenderTargets.length,1);assert.equal(s.lightRenderTargets[0].IsValid(),false);assert.equal(s._lightDepthStencil.IsValid(),false);
  fail.mock.restore();s.SetupShadowMaps();assert.equal(s.lightRenderTargets[0].IsValid(),true);assert.equal(s._lightDepthStencil.IsValid(),true);
});

test('shadow allocation can use a supplied context without consulting the installed context',t=>{
  const {scene,context}=setup(t),s=scene(),al=new Tr2RenderContextALStub(),other=new Tr2RenderContext();
  al.CreateDevice();other.SetRenderContextAL(al);t.after(()=>al.Destroy());
  s.shadowSize=16;fillLights(s,1);
  t.mock.method(context,'CreateTexture',()=>{throw Error('installed context used');});
  s.SetupShadowMaps(other);assert.equal(s.lightRenderTargets[0].IsValid(),true);assert.equal(s._lightDepthStencil.IsValid(),true);
});

test('cubemap acquisition uses the supplied host and clears the old reference before a failed request',t=>{
  const {scene}=setup(t),s=scene(),host=new StubResMan();s.backgroundCubemapPath='res:/cube.dds';
  s.SetBackgroundCubemapResPath(host);const old=s.backgroundCubemapRes;assert.ok(old);
  assert.equal(host.requests.length,1);s.backgroundCubemapPath='res:/broken.dds';
  assert.throws(()=>s.SetBackgroundCubemapResPath({GetResource(){throw Error('request failed');}}),/request failed/);
  assert.equal(s.backgroundCubemapRes,null);assert.equal(old.IsGood(),false,'shared resource is not destroyed by replacement');
});

test('RenderShadows draws a map for each spotlight, binds it and keeps the light view-projection; wide lights stay white',t=>{
  const {scene,context}=setup(t),s=scene();s.Initialize();
  const spot=Tr2InteriorLightSource.from({position:[0,2,2],coneDirection:[0,-1,-1],coneAlphaOuter:30,radius:3});
  const wide=Tr2InteriorLightSource.from({position:[0,2,0],coneDirection:[0,-1,0],coneAlphaOuter:90,radius:3});
  s.AddLightSource(spot);s.AddLightSource(wide);
  // Not persisted, so set and notified directly rather than through the values door.
  s.renderShadows=true;s.shadowCount=4;s.shadowSize=32;s.OnModified(['renderShadows','shadowCount','shadowSize']);
  const store=Tr2VariableStore.globalStore();
  frame(context);
  s._RenderShadows(context);
  assert.equal(store.FindVariable('SpotlightShadow0').GetValue(),s.lightRenderTargets[0],'the spotlight binds its own map');
  assert.equal(store.FindVariable('SpotlightShadow1').GetValue(),s._whiteTexture,'a light at 90 degrees or wider casts nothing');
  assert.notDeepEqual(Array.from(spot.viewProjection),[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],'the spotlight keeps a view-projection');
  assert.deepEqual(Array.from(wide.viewProjection),[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
  assert.equal(context.GetEffectStateManager().IsDepthTestInverted(),false,'the depth test is restored');
});

// Carbon's OnModified reloads the cube map and marks the shadow maps dirty, nothing else (Tr2InteriorScene.cpp:209-222):
// a visualizeMethod edit reaches no cell, which has no SetVisualizeMethod.
test('a visualizeMethod edit with a cell held notifies and forwards nothing to the cell',async t=>{
  const {CjsSpaceInteriorCell}=await import('../../../npm/dist/character/space/CjsSpaceInteriorCell.js');
  const {scene}=setup(t),s=scene();s.cells.Append(new CjsSpaceInteriorCell());s.Initialize();
  s.visualizeMethod=1;assert.doesNotThrow(()=>s.OnModified(['visualizeMethod']));
});
