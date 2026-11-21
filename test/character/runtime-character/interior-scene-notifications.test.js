import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import assert from 'node:assert/strict';
import test from 'node:test';
import {blue,INotify,IInitialize,NotifyModified} from '../../../npm/dist/blue/index.js';
import {CjsSchema} from '../../../npm/dist/blue/schema/index.js';
import {Tr2InteriorScene} from '../../../npm/dist/character/index.js';
import {Tr2RenderContext,Tr2RenderContext_GetMainThreadRenderContext,Tr2VariableStore} from '../../../npm/dist/trinity/index.js';
import {Tr2RenderContextALStub} from '../../../npm/dist/trinityal/index.js';
import {PixelFormat,Tr2GpuUsage} from '../../../npm/dist/global/consts/renderContext/index.js';
import {StubResMan} from '../../support/stubResMan.js';

function setup(t) {
  const context=Tr2RenderContext_GetMainThreadRenderContext(),oldAL=context.GetRenderContextAL(),oldManager=blue.resMan;
  const al=new Tr2RenderContextALStub();al.CreateDevice();context.SetRenderContextAL(al);blue.resMan=new StubResMan();
  const scenes=[];t.after(()=>{for(const scene of scenes)scene.Destruct();context.SetRenderContextAL(oldAL);blue.resMan=oldManager;al.Destroy();});
  return {context,al,manager:blue.resMan,scene:()=>{const scene=new Tr2InteriorScene();scenes.push(scene);return scene;}};
}

// lights is Be::READ (Tr2InteriorScene_Blue.cpp:336): fill the scene's own list, never replace it.
function fillLights(s,count){s.lights.ReplaceItems(Array.from({length:count},()=>CjsGraph.from('Tr2InteriorLightSource', {})));}

test('interior scene initialization acquires cubemap and native white shadows and preserves the assigned effect',t=>{
  const {scene,manager}=setup(t),s=scene(),effect={};s.backgroundCubemapPath='res:/environment.dds';s.backgroundEffect=effect;
  assert.equal(CjsGraph.cast(s,IInitialize),s);assert.equal(CjsGraph.cast(s,INotify),s);assert.equal(s.Initialize(),true);
  assert.equal(s.backgroundCubemapRes,manager.resources.get('res:/environment.dds'));
  // Carbon requests by path alone; the extension picks the factory (Tr2InteriorScene.cpp:181,1399).
  assert.equal(manager.requests[0].path,'res:/environment.dds');assert.equal(s.backgroundEffect,effect);
  assert.equal(s._whiteTexture,manager.resources.get('res:/texture/global/white.dds'));
  assert.equal(manager.requests[1].path,'res:/texture/global/white.dds');
  // Carbon's constructor also takes the noise texture RenderShadows registers (cpp:178-179).
  assert.equal(manager.requests[2].path,'res:/texture/global/noise.png');
  for(let i=0;i<4;i++)assert.equal(Tr2VariableStore.globalStore().FindVariable(`SpotlightShadow${i}`).GetValue(),s._whiteTexture);
  assert.equal(s.lightRenderTargets.length,0);assert.equal(s._lightDepthStencil,null);
  CjsGraph.set(s, {backgroundCubemapPath:''});assert.equal(s.backgroundCubemapRes,null);assert.equal(manager.requests.length,3);
});

// A frame always has a viewport; the stub context starts without one.
function frame(context){context.GetEffectStateManager().SetViewport({x:0,y:0,width:64,height:64,minZ:0,maxZ:1});}

test('background, count and size edits notify per member, and size and count rebuild once, at the next shadow pass',t=>{
  const {scene,context,manager}=setup(t),s=scene();fillLights(s,3);s.Initialize();frame(context);
  const notify=t.mock.method(s,'OnModified'),setupMaps=t.mock.method(s,'SetupShadowMaps'),create=t.mock.method(context,'CreateTexture');
  CjsGraph.set(s, {backgroundCubemapPath:'res:/sky.dds',shadowCount:2,shadowSize:64});
  assert.deepEqual(notify.mock.calls.map(call=>call.arguments[0]),['backgroundCubemapPath','shadowCount','shadowSize']);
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
  CjsGraph.set(s, {shadowCount:2,shadowSize:64});assert.equal(s._shadowMapsDirty,false);
  s._RenderShadows(context);assert.equal(setupMaps.mock.callCount(),1,'a clean pass does not rebuild');
});

test('a lights list change marks the shadow maps dirty without rebuilding them',t=>{
  const {scene}=setup(t),s=scene();s.shadowSize=16;s.SetupShadowMaps();assert.equal(s._shadowMapsDirty,false);
  const setupMaps=t.mock.method(s,'SetupShadowMaps');
  const light=CjsGraph.from('Tr2InteriorLightSource', {}),other=CjsGraph.from('Tr2InteriorLightSource', {});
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
  s.shadowCount=0;NotifyModified(s,'shadowCount');assert.equal(s._shadowMapsDirty,true);assert.equal(s.lightRenderTargets.length,2);
  // RenderShadows returns before its rebuild while shadows are off (cpp:711-719).
  s._RenderShadows(Tr2RenderContext_GetMainThreadRenderContext());assert.equal(s._shadowMapsDirty,true);assert.equal(s.lightRenderTargets.length,2);
  s.SetupShadowMaps();assert.equal(s.lightRenderTargets.length,0);
  assert.ok(oldTargets.every(target=>!target.IsValid()));assert.equal(oldDepth.IsValid(),false);
  assert.equal(s._lightDepthStencil.IsValid(),true,'zero targets still owns a depth surface');
  s.lights.Clear();s.shadowCount=4;s.SetupShadowMaps();assert.equal(s.lightRenderTargets.length,0);assert.equal(s._lightDepthStencil.IsValid(),true);
});

test('unrelated native notified members do not recreate shadow targets',t=>{
  const {scene}=setup(t),s=scene();s.shadowSize=32;fillLights(s,1);s.SetupShadowMaps();
  const target=s.lightRenderTargets[0],depth=s._lightDepthStencil,setupMaps=t.mock.method(s,'SetupShadowMaps');
  CjsGraph.set(s, {renderShadows:false,optimizeShadows:false,debugRenderShadowMaps:true,visualizeMethod:1});
  assert.equal(setupMaps.mock.callCount(),0);assert.equal(s._shadowMapsDirty,false);assert.equal(s.lightRenderTargets[0],target);assert.equal(s._lightDepthStencil,depth);
});

test('shadow rebuild and final destruction release old AL surfaces exactly once',t=>{
  const {scene}=setup(t),s=scene();s.shadowSize=32;fillLights(s,1);s.SetupShadowMaps();
  const target=s.lightRenderTargets[0],depth=s._lightDepthStencil;
  const targetDestroy=t.mock.method(target.GetRenderTarget(),'Destroy'),depthDestroy=t.mock.method(depth.GetDepthStencil(),'Destroy');
  s.SetupShadowMaps();assert.equal(targetDestroy.mock.callCount(),1);assert.equal(depthDestroy.mock.callCount(),1);
  const nextTarget=s.lightRenderTargets[0],nextDepth=s._lightDepthStencil;s.Destruct();s.Destruct();
  assert.equal(nextTarget.IsValid(),false);assert.equal(nextDepth.IsValid(),false);assert.equal(s.lightRenderTargets.length,0);assert.equal(s._lightDepthStencil,null);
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
  const spot=CjsGraph.from('Tr2InteriorLightSource', {position:[0,2,2],coneDirection:[0,-1,-1],coneAlphaOuter:30,radius:3});
  const wide=CjsGraph.from('Tr2InteriorLightSource', {position:[0,2,0],coneDirection:[0,-1,0],coneAlphaOuter:90,radius:3});
  s.AddLightSource(spot);s.AddLightSource(wide);
  CjsGraph.set(s, {renderShadows:true,shadowCount:4,shadowSize:32});
  const store=Tr2VariableStore.globalStore();
  frame(context);
  s._RenderShadows(context);
  assert.equal(store.FindVariable('SpotlightShadow0').GetValue(),s.lightRenderTargets[0],'the spotlight binds its own map');
  assert.equal(store.FindVariable('SpotlightShadow1').GetValue(),s._whiteTexture,'a light at 90 degrees or wider casts nothing');
  assert.notDeepEqual(Array.from(spot.viewProjection),[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],'the spotlight keeps a view-projection');
  assert.deepEqual(Array.from(wide.viewProjection),[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
  assert.equal(context.GetEffectStateManager().IsDepthTestInverted(),false,'the depth test is restored');
});
