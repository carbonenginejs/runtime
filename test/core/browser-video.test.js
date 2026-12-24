import { Tr2TextureALWebgl2 } from "../../npm/dist/trinityal/webgl2/index.js";
import { FakeWebgl2, FakeRenderContext } from "../trinityal/webgl2/fakeWebgl2.js";
import assert from "node:assert/strict";
import test from "node:test";
import { VideoPlayer } from "../../npm/dist/core/platform/index.js";
import { BlueResMan } from "../../npm/dist/blue/index.js";
import { RegisterVideoPlaylists } from "../../npm/dist/core/platform/index.js";
import { TriTextureRes } from "../../npm/dist/trinity/resources/index.js";
import { RealizeTexture } from "../../npm/dist/trinity/core/Tr2ImageIOHelpers.js";
import { Tr2TexturedPointLight, TriTextureParameter } from "../../npm/dist/trinity/index.js";
import { CjsWebgpuTextureAL } from "../../npm/dist/trinityal/webgpu/CjsWebgpuTextureAL.js";
import { Tr2MsaaDesc, Tr2TextureSubresource } from "../../npm/dist/trinityal/index.js";
import { Tr2CpuUsage, Tr2GpuUsage } from "../../npm/dist/trinityal/consts/index.js";
import { Tr2PlatformInfo } from "../../npm/dist/core/platform/Tr2PlatformInfo.js";
import { Webgl2LightAveraging, WebgpuLightAveraging } from "../../npm/dist/trinityal/consts/index.js";

function fixture()
{
  let id = 0, now = 0;
  const raf = new Map(), timers = new Map(), videos = [], revoked = [];
  const counts = { allocations: 0, uploads: 0, reads: 0, destroys: 0, modes: [] };
  // What the backend's average answers; a test may swap it for a pending promise.
  const state = { answer: () => Promise.resolve(new Float32Array([1,0,0,1])) };
  const host = {
    Blob, URL: {createObjectURL: () => "blob:" + ++id, revokeObjectURL: url => revoked.push(url)},
    performance: {now: () => now++},
    requestAnimationFrame: fn => { raf.set(++id, fn); return id; },
    cancelAnimationFrame: key => raf.delete(key),
    setTimeout: (fn, ms) => { timers.set(++id, {fn, ms}); return id; },
    clearTimeout: key => timers.delete(key),
    document: {createElement(type) {
      if (type === "canvas") throw new Error("the player must not make a canvas: there is no blocking fallback");
      const listeners = new Map(), frames = new Map();
      const video = { currentTime: 0, duration: 12, videoWidth: 640, videoHeight: 360, readyState: 2,
        listeners, frames, playError: null, paused: true,
        addEventListener: (name, fn) => listeners.set(name, fn),
        removeEventListener: name => listeners.delete(name),
        requestVideoFrameCallback: fn => {frames.set(++id,fn); return id;},
        cancelVideoFrameCallback: key => frames.delete(key),
        play() {this.paused=false; return this.playError ? Promise.reject(this.playError) : Promise.resolve();},
        pause() {this.paused=true;}, load() {}, removeAttribute() {},
        event(name) {const listener=listeners.get(name); if (listener) listener();},
        frame(serial, time) {const fn=frames.values().next().value; frames.clear(); fn(time,{presentedFrames:serial,mediaTime:time/1000});}
      };
      videos.push(video);
      return video;
    }}
  };
  const render = { IsValid: () => true, CreateTexture(desc) {
    counts.allocations++;
    let valid = true;
    return { IsValid: () => valid, GetMemoryClass: () => 1, SetName() {},
      Destroy() {if(valid) counts.destroys++;valid=false;},
      UpdateSubresource() {counts.uploads++;return 0;}, GetDesc: () => desc,
      // Tr2TextureAL.RequestAverageColor: an asynchronous average; this backend answers red.
      RequestAverageColor(modes, video) { counts.reads++; counts.modes.push(modes.webgl2); assert.equal(modes.webgpu, Tr2PlatformInfo.webgpuLightAveraging); assert.ok(video); return state.answer(modes); } };
  }};
  const player = new VideoPlayer({host, getRenderContext: () => render});
  const texture = new TriTextureRes();
  texture.Initialize("dynamic:/color/0,0,0,1", "");
  player.bgraTexture = texture;
  const flush = () => {const work=[...raf.values()];raf.clear();for(const fn of work) fn(now);};
  // The fake timers fire only when a test calls them; advance moves the clock a test fires one at.
  const advance = ms => { now += ms; };
  return {host,player,texture,render,videos,raf,timers,revoked,counts,flush,state,advance};
}
const settle = async () => { for(let i=0;i<8;i++) await Promise.resolve(); };

test("decoded frames upload once for 100 consumers; media clock, cached light colour and bounded readback", async () =>
{
  const f=fixture();f.player.Create(new Uint8Array([1]));
  const v=f.videos[0];assert.equal(v.muted,true);assert.equal(v.playsInline,true);
  // Carbon media_time is uint64_t nanoseconds (VideoPlayer_Blue.cpp:88-91).
  v.currentTime=2.5;assert.equal(f.player.GetMediaTime(),2_500_000_000);
  f.player.Seek(1_250_000_000);assert.equal(v.currentTime,1.25);
  v.frame(1,0);await settle();
  assert.deepEqual(Array.from(f.texture.GetAverageColor()),[1,0,0,1]);
  for(let i=0;i<100;i++) {RealizeTexture(f.texture,f.render);f.texture.GetAverageColor();}
  assert.equal(f.counts.uploads,1);assert.equal(f.counts.reads,1);assert.equal(f.counts.allocations,1);
  v.frame(2,40);v.frame(3,80);assert.equal(f.counts.reads,1,"no sample inside the interval");
  v.frame(4,130);await settle();v.frame(5,170);
  assert.equal(f.counts.reads,2);
  assert.deepEqual(f.counts.modes,[Webgl2LightAveraging.APPROXIMATION,Webgl2LightAveraging.APPROXIMATION],"WebGL2 defaults to APPROXIMATION");
  const light=new Tr2TexturedPointLight();light.texture=f.texture;light.Update();
  assert.equal(f.counts.reads,2,"light consumes cached colour without sampling");
  f.player.Pause();assert.equal(v.paused,true);assert.equal(f.timers.size,0);
  f.player.Resume();assert.equal(v.paused,false);
  f.player.Destruct();assert.equal(v.frames.size,0);assert.equal(v.listeners.size,0);
  assert.equal(f.timers.size,0);assert.equal(f.revoked.length,1);
});

test("dimension changes and resource recreation upload current frame without per-frame rebinding", () =>
{
  const f=fixture();let notifications=0;
  const listener={Changed(){notifications++;}};
  f.texture.OnTextureChange().RegisterListener(listener,listener.Changed);
  f.player.Create(new Uint8Array([1]));const v=f.videos[0];v.frame(1,0);
  const first=f.texture.GetTexture(), count=notifications;
  v.frame(2,40);assert.equal(f.texture.GetTexture(),first);assert.equal(notifications,count);
  v.videoWidth=1280;v.frame(3,80);assert.notEqual(f.texture.GetTexture(),first);
  assert.equal(f.texture.GetWidth(),1280);assert.equal(f.texture.GetHeight(),360);
  assert.equal(f.counts.allocations,2);assert.equal(f.counts.destroys,1);
  f.texture.ReleaseResources();f.player.OnTick(0,0,null);RealizeTexture(f.texture,f.render);
  assert.equal(f.counts.allocations,3);assert.equal(f.counts.uploads,4);
  f.player.Destruct();
});

test("old clip callbacks and in-flight samples cannot overwrite the replacement", async () =>
{
  const f=fixture();let finish;f.state.answer=()=>new Promise(done=>finish=done);
  f.player.Create(new Uint8Array([1]));const old=f.videos[0];
  old.frame(1,0);const callback=old.frames.values().next().value;
  assert.equal(f.counts.reads,1);f.texture.SetAverageColor(0,0,1,1);
  f.player.Create(new Uint8Array([2]));finish(new Float32Array([1,0,0,1]));callback(200,{presentedFrames:2});await settle();
  assert.deepEqual(Array.from(f.texture.GetAverageColor()),[0,0,1,1],"the old clip's sample is discarded");
  assert.equal(old.frames.size,0);assert.equal(old.listeners.size,0);
  f.state.answer=()=>Promise.resolve(new Float32Array([1,0,0,1]));
  f.videos[1].frame(1,0);await settle();assert.deepEqual(Array.from(f.texture.GetAverageColor()),[1,0,0,1]);
  f.player.Destruct();assert.equal(f.revoked.length,2);
});

test("the light-averaging settings: both OFF takes no sample; WEB_CODEC falls back to APPROXIMATION without WebCodecs", async t =>
{
  const webgl2=Tr2PlatformInfo.webgl2LightAveraging, webgpu=Tr2PlatformInfo.webgpuLightAveraging;
  t.after(()=>{Tr2PlatformInfo.webgl2LightAveraging=webgl2;Tr2PlatformInfo.webgpuLightAveraging=webgpu;});
  Tr2PlatformInfo.webgl2LightAveraging=Webgl2LightAveraging.OFF;Tr2PlatformInfo.webgpuLightAveraging=WebgpuLightAveraging.OFF;
  let f=fixture();f.player.Create(new Uint8Array([1]));f.videos[0].frame(1,0);await settle();
  assert.equal(f.counts.reads,0);assert.notDeepEqual(Array.from(f.texture.GetAverageColor()),[1,0,0,1],"no average is taken");f.player.Destruct();
  Tr2PlatformInfo.webgpuLightAveraging=WebgpuLightAveraging.COMPUTE;Tr2PlatformInfo.webgl2LightAveraging=Webgl2LightAveraging.WEB_CODEC;
  f=fixture();f.host.VideoFrame=class { copyTo() {} };
  f.player.Create(new Uint8Array([1]));f.videos[0].frame(1,0);await settle();
  assert.deepEqual(f.counts.modes,[Webgl2LightAveraging.WEB_CODEC]);f.player.Destruct();
  f=fixture();
  f.player.Create(new Uint8Array([1]));f.videos[0].frame(1,0);await settle();
  assert.deepEqual(f.counts.modes,[Webgl2LightAveraging.APPROXIMATION],"no WebCodecs in this host");f.player.Destruct();
});

test("autoplay denial waits for host Resume and does not trigger playlist retries", async () =>
{
  const f=fixture();let errors=0;f.player.onError=()=>errors++;
  f.player.Pause();f.player.Create(new Uint8Array([1]));const v=f.videos[0];
  v.playError=Object.assign(new Error("gesture required"),{name:"NotAllowedError"});
  f.player.Resume();await settle();assert.equal(f.player.autoplayBlocked,true);
  assert.equal(f.timers.size,0);assert.equal(errors,0);
  v.playError=null;f.player.Resume();await settle();assert.equal(f.player.autoplayBlocked,false);
  f.player.Destruct();
});

test("shared playlists advance, loop, preserve identity on replacement and clean up on manager clear", async () =>
{
  const f=fixture(),paths=[];
  const manager=new BlueResMan({source:{Read(path){paths.push(path);return new Uint8Array([1]);}}});
  const options={random:()=>0.999,host:f.host,createPlayer:()=>new VideoPlayer({host:f.host,getRenderContext:()=>f.render})};
  RegisterVideoPlaylists(manager,{hangarvideos:["res:/a.webm","res:/b.webm"]},options);
  const texture=manager.GetResource("dynamic:/hangarvideos");
  for(let i=0;i<100;i++) assert.equal(manager.GetResource("dynamic:/hangarvideos"),texture);
  await settle();assert.equal(f.videos.length,1);assert.deepEqual(paths,["res:/a.webm"]);
  f.videos[0].frame(1,0);f.videos[0].event("ended");await settle();assert.equal(paths[1],"res:/b.webm");
  f.videos[1].event("ended");await settle();assert.equal(paths[2],"res:/a.webm");
  RegisterVideoPlaylists(manager,{hangarvideos:["res:/c.webm"]},options);await settle();
  assert.equal(manager.GetResource("dynamic:/hangarvideos"),texture);assert.equal(paths[3],"res:/c.webm");
  manager.Clear();assert.equal(f.timers.size,0);assert.equal(f.raf.size,0);
  assert.equal(f.videos.at(-1).listeners.size,0);assert.equal(f.revoked.length,4);
});

test("failed codec and stalled video make at most one pass through playlist", async () =>
{
  const f=fixture(),manager=new BlueResMan({source:{Read:()=>new Uint8Array([1])}});
  RegisterVideoPlaylists(manager,{hangarvideos:["res:/a.webm","res:/b.webm"]},
    {host:f.host,createPlayer:()=>new VideoPlayer({host:f.host,getRenderContext:()=>f.render})});
  const texture=manager.GetResource("dynamic:/hangarvideos");await settle();
  f.videos[0].error={code:3,message:"decode failed"};f.videos[0].event("error");const retry=[...f.timers.values()].find(x=>x.ms===1000);
  assert.ok(retry);f.timers.clear();retry.fn();await settle();
  const watchdog=[...f.timers.values()].find(x=>x.ms===15000);assert.ok(watchdog);f.advance(15000);watchdog.fn();
  assert.ok(texture.videoController.error);assert.equal(f.timers.size,0);
  manager.Clear();
});

test("unload during a byte read ignores its late completion", async () =>
{
  const f=fixture();let finish;
  const manager=new BlueResMan({source:{Read:()=>new Promise(resolve=>finish=resolve)}});
  RegisterVideoPlaylists(manager,{hangarvideos:["res:/a.webm"]},
    {host:f.host,createPlayer:()=>new VideoPlayer({host:f.host,getRenderContext:()=>f.render})});
  manager.GetResource("dynamic:/hangarvideos");await settle();manager.Clear();
  finish(new Uint8Array([1]));await settle();assert.equal(f.videos.length,0);assert.equal(f.timers.size,0);
});

test("a texture parameter registers no texture-change listener and binds each new video texture", () =>
{
  // Carbon registers here (TriTextureParameter.cpp:258) to refresh m_cachedTexture; ours reads the texture at each bind.
  const f=fixture(),parameter=new TriTextureParameter();let bound=null;
  const context=Object.assign(f.render,{SetSrv__TextureAL:(stage,register,texture)=>{bound=texture;return 0;}});
  const bind=()=>{parameter.SetSrv(1,0,0,context);return bound;};
  parameter.SetResource(f.texture);
  assert.equal(f.texture.OnTextureChange().listeners.length,0);

  f.player.Create(new Uint8Array([1]));const video=f.videos[0];
  video.frame(1,0);const first=bind();
  assert.ok(first.IsValid());assert.equal(first,f.texture.GetTexture());
  video.frame(2,40);assert.equal(bind(),first,"a frame updates the same GPU texture");

  video.videoWidth=320;video.videoHeight=180;video.frame(3,80);const resized=bind();
  assert.notEqual(resized,first,"a new frame size makes a new GPU texture");
  assert.ok(resized.IsValid());assert.equal(resized,f.texture.GetTexture());
  f.player.Destruct();
});

test("WebGPU external frame upload uses straight sRGB copy and leaves byte uploads unchanged", () =>
{
  const calls=[];const texture=new CjsWebgpuTextureAL();
  texture._texture={};texture._format="rgba8unorm";texture._gpuUsage=Tr2GpuUsage.RENDER_TARGET;
  texture._webgpu={GetGeneration:()=>1,IsReady:()=>true,GetDevice:()=>({queue:{copyExternalImageToTexture:(...args)=>calls.push(args),writeTexture:(...args)=>calls.push(args)}})};
  texture._desc={GetWidth:()=>640,GetHeight:()=>360,GetMipWidth:()=>640,GetMipHeight:()=>360,GetType:()=>0,GetArraySize:()=>1,GetTrueMipCount:()=>1};
  const region=Tr2TextureSubresource.create__MipLevel(0),video={};
  assert.equal(texture.UpdateSubresource(region,video,0,0),0);
  assert.equal(calls[0][0].source,video);assert.equal(calls[0][1].premultipliedAlpha,false);
  assert.equal(calls[0][1].colorSpace,"srgb");
  const bytes=new Uint8Array(4);texture.UpdateSubresource(region,bytes,4,4);
  assert.equal(calls[1][1],bytes);
});


test("GPU colour reads coalesce and discard completed results from replaced clips and storage", async () =>
{
  const f=fixture();f.player.Create(new Uint8Array([1]));const v=f.videos[0];v.frame(1,0);await settle();
  let resolve, requests=0;
  const texture=f.texture.GetTexture();
  texture.RequestAverageColor=()=>{requests++;return new Promise(done=>{resolve=done;});};
  v.frame(2,150);v.frame(3,300);assert.equal(requests,1);
  assert.deepEqual(Array.from(f.texture.GetAverageColor()),[1,0,0,1]);
  resolve(new Float32Array([0,1,0,1]));await settle();
  assert.deepEqual(Array.from(f.texture.GetAverageColor()),[0,1,0,1]);assert.equal(f.counts.reads,1);
  v.frame(4,450);f.player.Create(new Uint8Array([2]));
  resolve(new Float32Array([0,0,1,1]));await settle();
  assert.deepEqual(Array.from(f.texture.GetAverageColor()),[0,1,0,1]);
  const next=f.videos[1];next.frame(1,0);assert.equal(requests,3);
  f.texture.ReleaseResources();resolve(new Float32Array([1,0,1,1]));await settle();
  assert.deepEqual(Array.from(f.texture.GetAverageColor()),[0,1,0,1]);f.player.Destruct();
});

test("Carbon player methods use media nanoseconds, expose unknown alpha, clear and retarget storage", () =>
{
  const f=fixture();assert.throws(()=>f.player.GetVideoInfo(),/not yet parsed/);
  f.player.Create(new Uint8Array([1]));const v=f.videos[0];
  v.buffered={length:2,end:index=>index===1?9:3};
  assert.equal(f.player.GetDownloadedMediaTime(),9_000_000_000);
  assert.deepEqual(f.player.GetVideoInfo(),{width:640,height:360,hasAlpha:null});
  v.frame(1,0);f.flush();const first=f.texture.GetTexture();
  f.player.OnTick(1000000000,2000000000,null);assert.equal(f.counts.uploads,1);
  f.player.ClearTextures();assert.equal(f.texture.GetTexture(),first);
  assert.deepEqual(Array.from(f.texture.GetAverageColor()),[0,0,0,0]);assert.equal(f.counts.uploads,2);
  f.player._OnNotifyMember();f.player.OnTick(0,0,null);assert.equal(f.counts.uploads,3);
  const other=new TriTextureRes();other.Initialize("dynamic:/color/0,0,0,1", "");
  f.player.SetBgraTexture(other);assert.equal(f.player.GetBgraTexture(),other);
  assert.equal(f.texture.loadedBitmap,null);
  f.player.OnTick(0,0,null);assert.equal(other.GetWidth(),640);f.player.Destruct();
});


test("colour backend failures preserve playback and retry only after texture recreation", async () =>
{
  const f=fixture();f.player.Create(new Uint8Array([1]));const v=f.videos[0];v.frame(1,0);await settle();
  let requests=0;f.texture.GetTexture().RequestAverageColor=()=>{requests++;throw new Error("sampling failed");};
  v.frame(2,150);v.frame(3,300);assert.equal(requests,1);
  assert.match(f.player.averageColorError.message,/sampling failed/);assert.equal(f.player.error,null);
  assert.equal(f.player.video,v);assert.equal(f.counts.uploads,3);
  f.texture.ReleaseResources();v.frame(4,450);f.flush();
  assert.equal(f.player.averageColorError,null);assert.equal(f.counts.reads,2);f.player.Destruct();
});


test("video renderer bridge creates WebGL2-compatible storage and updates both retained views", () =>
{
  const {gl,calls}=FakeWebgl2(),context=FakeRenderContext(gl),f=fixture();
  context.IsValid=()=>true;
  context.CreateTexture=(desc,{msaa=new Tr2MsaaDesc(),gpuUsage=Tr2GpuUsage.NONE,cpuUsage=Tr2CpuUsage.NONE,initialData=null})=>{const texture=new Tr2TextureALWebgl2();assert.equal(texture.Create(desc,msaa,gpuUsage,cpuUsage,initialData,context),0);return texture;};
  f.player._getRenderContext=()=>context;
  f.player.Create(new Uint8Array([1]));f.videos[0].frame(1,0);
  const texture=f.texture.GetTexture(),source=f.videos[0],region=Tr2TextureSubresource.create__MipLevel(0);
  assert.equal(texture.UpdateSubresource(region,source,0,0,context),0);
  const first=texture._texture,twin=texture._twin,allocations=calls.filter(c=>c[0]==="createTexture").length;
  assert.ok(twin);assert.equal(texture.UpdateSubresource(region,source,0,0,context),0);
  assert.equal(texture._texture,first);assert.equal(texture._twin,twin);
  assert.equal(calls.filter(c=>c[0]==="createTexture").length,allocations);
  assert.equal(calls.filter(c=>c[0]==="texSubImage2D"&&c.at(-1)===source).length,6);
  texture.Destroy();f.player.Destruct();
});


test("player never sends video into bitmap publication and retries unavailable devices", () =>
{
  const f=fixture(), original=f.texture.CreateFromHostBitmap.bind(f.texture), values=[];
  f.texture.CreateFromHostBitmap=value=>{values.push(value);return original(value);};
  f.render.IsValid=()=>false;
  f.player.Create(new Uint8Array([1]));f.videos[0].frame(1,0);
  assert.equal(f.counts.allocations,0);
  f.render.IsValid=()=>true;f.player.OnTick(0,0,null);
  assert.deepEqual(values,[]);assert.equal(f.counts.uploads,1);
  assert.equal(f.texture.loadedBitmap,null);assert.equal(f.texture.GetBitmap(),null);
  f.videos[0].frame(2,40);assert.deepEqual(values,[]);
  assert.equal(f.counts.allocations,1);assert.equal(f.counts.uploads,2);
  f.player.Destruct();
});

test("a paused playlist recreates its frame on bind after device loss", () =>
{
  const f=fixture();f.texture.videoController={video:f.player};
  f.player.Create(new Uint8Array([1]));f.videos[0].frame(1,0);f.player.Pause();
  const previous=f.texture.GetTexture();f.texture.ReleaseResources();
  const replacement=RealizeTexture(f.texture,f.render);
  assert.ok(replacement);assert.notEqual(replacement,previous);
  assert.equal(f.counts.uploads,2);assert.equal(f.counts.allocations,2);
  assert.equal(f.player.IsPaused(),true);assert.equal(f.texture.loadedBitmap,null);
  f.player.Destruct();
});
