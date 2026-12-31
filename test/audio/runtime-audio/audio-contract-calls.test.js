import test from "node:test";
import assert from "node:assert/strict";
import { AudEmitter, AudGameObjResource, AudListener, AudManager, AudUIPlayer, SoundPrioritization, Tr2AudioStretchBase } from "../../../npm/dist/audio/index.js";
import { BlueScriptCallback } from "../../../npm/dist/blue/exposure/BlueScriptCallback.js";
import { WwiseSoundEngineStubWith, AudioManagerWith } from "../../support/audioStub.js";
import { CjsWwiseSoundEngineStub } from "../../../npm/dist/audio/CjsWwiseSoundEngineStub.js";

for (const missing of [ "IsCulled", "Wake" ])
{
  test(`disabling culling requires the registered emitter's ${missing} contract`, () =>
  {
    const prioritization = new SoundPrioritization();
    const emitter = new AudEmitter();
    emitter.IsCulled = () => true;
    emitter[missing] = undefined;
    prioritization.RegisterGameObject(emitter);
    assert.throws(() => prioritization.DisableAudioCulling(), TypeError);
    assert.equal(prioritization.GetAudioCullingEnabled(), true, "failed wake must not report culling disabled");
  });
}

test("disabling culling wakes only the culled registered emitters", () =>
{
  const prioritization = new SoundPrioritization();
  const awake = new AudEmitter(), culled = new AudEmitter(), calls = [];
  Object.assign(awake, { IsCulled: () => false, Wake: () => calls.push("awake") });
  Object.assign(culled, { IsCulled: () => true, Wake: () => calls.push("culled") });
  prioritization.RegisterGameObject(awake);
  prioritization.RegisterGameObject(culled);
  prioritization.DisableAudioCulling();
  assert.deepEqual(calls, [ "culled" ]);
  assert.equal(prioritization.GetAudioCullingEnabled(), false);
});

test("stretch audio requires GetPosition on a present listener", t =>
{
  const previous = AudGameObjResource.manager;
  t.after(() => { AudGameObjResource.manager = previous; });
  AudGameObjResource.manager = null;
  const stretch = new Tr2AudioStretchBase();
  const listener = new AudListener();
  listener.GetPosition = undefined;
  const manager = new AudManager();
  manager.GetListener = () => listener;
  AudGameObjResource.manager = manager;
  assert.throws(() => stretch.Update([ 0, 0, 0 ], [ 10, 0, 0 ]), TypeError);
});

test("stretch audio projects the listener and retains its headless placement", t =>
{
  const previous = AudGameObjResource.manager;
  t.after(() => { AudGameObjResource.manager = previous; });
  AudGameObjResource.manager = null;
  const stretch = new Tr2AudioStretchBase(), listener = new AudListener(), positions = [];
  listener.GetPosition = () => [ 4, 3, 0 ];
  stretch.stretchEmitter.SetPosition = (_front, _top, position) => positions.push(Array.from(position));
  const manager = new AudManager();
  manager.GetListener = () => listener;
  AudGameObjResource.manager = manager;
  stretch.Update([ 0, 0, 0 ], [ 10, 0, 0 ]);
  AudGameObjResource.manager = null;
  stretch.Update([ 0, 0, 0 ], [ 10, 0, 0 ]);
  assert.deepEqual(positions, [ [ 4, 0, 0 ], [ 0, 0, 0 ] ]);
});

test("stretch audio faces every emitter a fixed front and top, and keeps the mid one at the source behind it (fixes CE-388)", t =>
{
  const previous = AudGameObjResource.manager;
  t.after(() => { AudGameObjResource.manager = previous; });
  const stretch = new Tr2AudioStretchBase(), listener = new AudListener(), placed = [];
  for (const emitter of [ stretch.sourceEmitter, stretch.destinationEmitter, stretch.stretchEmitter ])
    emitter.SetPosition = (front, top, position) => placed.push([ Array.from(front), Array.from(top), Array.from(position) ]);
  const manager = new AudManager();
  manager.GetListener = () => listener;
  AudGameObjResource.manager = manager;

  // Tr2AudioStretchBase.cpp:40: (0,1,0) and (0,0,1), whatever the beam's direction.
  listener.GetPosition = () => [ 4, 3, 0 ];
  stretch.Update([ 0, 0, 0 ], [ 10, 0, 0 ]);
  assert.deepEqual(placed.map(([ front, top ]) => [ front, top ]), Array(3).fill([ [ 0, 1, 0 ], [ 0, 0, 1 ] ]));

  // Behind the source the emitter stays at the source wherever the beam is; between the ends it follows the camera.
  placed.length = 0;
  listener.GetPosition = () => [ 95, 0, 0 ];
  stretch.Update([ 100, 0, 0 ], [ 110, 0, 0 ]);
  listener.GetPosition = () => [ -5, 0, 0 ];
  stretch.Update([ 0, 0, 0 ], [ 10, 0, 0 ]);
  listener.GetPosition = () => [ 104, 7, 0 ];
  stretch.Update([ 100, 0, 0 ], [ 110, 0, 0 ]);
  assert.deepEqual([ placed[2][2], placed[5][2], placed[8][2] ], [ [ 100, 0, 0 ], [ 0, 0, 0 ], [ 104, 0, 0 ] ]);
});

test("a stretch audio's destructor stops its emitters (StretchAudio.cpp:45-48)", async () =>
{
  const { StretchAudio } = await import("../../../npm/dist/audio/trinity/audio/StretchAudio.js");
  const stretch = new StretchAudio(), stopped = [];
  stretch.Initialize();
  for (const emitter of [ stretch.sourceEmitter, stretch.destinationEmitter, stretch.stretchEmitter ]) emitter.StopAll = () => stopped.push(emitter.name);
  stretch._Destructor();
  assert.deepEqual(stopped, [ "stretch_source_sfx", "stretch_dest_sfx", "stretch_mid_sfx" ]);
});

test("a read stretch audio keeps only its read emitters registered (StretchAudio.cpp:35-43)", async t =>
{
  const { StretchAudio } = await import("../../../npm/dist/audio/trinity/audio/StretchAudio.js");
  const { DictReader } = await import("../../../npm/dist/blue/formats/graph/DictReader.js");
  const { CjsBlueDesMan } = await import("../../../npm/dist/blue/exposure/CjsBlueDesMan.js");
  const { CjsBlueTraversal } = await import("../../../npm/dist/blue/services/CjsBlueTraversal.js");
  const { CjsBlueScheduler } = await import("../../../npm/dist/blue/services/CjsBlueScheduler.js");
  const { BeClasses } = await import("../../../npm/dist/blue/exposure/registry.js");
  const previous = [ AudGameObjResource.manager, AudGameObjResource.backend, BeClasses.graph.desMan ];
  t.after(() => { [ AudGameObjResource.manager, AudGameObjResource.backend, BeClasses.graph.desMan ] = previous; });
  const live = new Set();
  AudGameObjResource.backend = WwiseSoundEngineStubWith({ RegisterGameObj: id => live.add(id), UnregisterGameObj: id => live.delete(id) });
  AudGameObjResource.manager = AudioManagerWith({ enabled: true });
  const desMan = new CjsBlueDesMan();
  desMan.maxTimeForPendingDeletes = 0;
  const traversal = new CjsBlueTraversal(), scheduler = new CjsBlueScheduler();
  scheduler.traversal = traversal;
  await desMan.Initialize({ traversal, os: { scheduler }, scenes: [] });
  BeClasses.graph.desMan = desMan;

  // The constructor's Initialize makes three named emitters, which register with the engine.
  assert.equal(new StretchAudio().stretchEmitter.name, "stretch_mid_sfx");
  live.clear();
  const read = new DictReader().CreateObject({
    _type: "StretchAudio",
    sourceEmitter: { _type: "AudEmitter", name: "read_source" },
    destinationEmitter: { _type: "AudEmitter", name: "read_dest" },
    stretchEmitter: { _type: "AudEmitter", name: "read_mid" }
  });
  desMan.BeginClaimsWalk(); desMan.EndClaimsWalk(); desMan.ProcessPendingDeletes();
  const kept = [ read.sourceEmitter, read.destinationEmitter, read.stretchEmitter ];
  assert.deepEqual(kept.map(emitter => emitter.name), [ "read_source", "read_dest", "read_mid" ]);
  // The constructor's three were released by the reader and ended, so they left the engine; the read ones stay.
  assert.deepEqual([ ...live ].sort((x, y) => x - y), kept.map(emitter => emitter.ID).sort((x, y) => x - y));
  assert.ok(kept.every(emitter => !emitter.IsDestructed()));
});

test("stretch lookup requires its initialized emitter receivers", () =>
{
  const stretch = new Tr2AudioStretchBase();
  assert.equal(stretch.FindEmitterByName("stretch_source_sfx"), stretch.sourceEmitter);
  stretch.sourceEmitter = null;
  assert.throws(() => stretch.FindEmitterByName("stretch_dest_sfx"), TypeError);
});

test("UI completion stores a script callback and invokes it", () =>
{
  const names = [];
  const player = new AudUIPlayer();
  // A function is wrapped where it enters (Carbon's m_callback is a BlueScriptCallback).
  player.eventSenderCallback = name => names.push(name);
  assert.ok(player.eventSenderCallback instanceof BlueScriptCallback);
  AudUIPlayer._InvokeCallback(player.eventSenderCallback, "function_event");
  const blue = new BlueScriptCallback(name => names.push(name));
  player.eventSenderCallback = blue;
  assert.equal(player.eventSenderCallback, blue);
  AudUIPlayer._InvokeCallback(blue, "blue_event");
  assert.deepEqual(names, [ "function_event", "blue_event" ]);
  assert.throws(() => { player.eventSenderCallback = { CallVoid() {} }; }, /function or a BlueScriptCallback/u);
});

test("UI completion fails when a Blue callback loses CallVoid", () =>
{
  const callback = new BlueScriptCallback(() => {});
  callback.CallVoid = undefined;
  assert.throws(() => AudUIPlayer._InvokeCallback(callback, "event"), TypeError);
});

test("UI playback preserves the backend result instead of inventing an unavailable position", t =>
{
  const previousManager = AudGameObjResource.manager, previousBackend = AudGameObjResource.backend;
  t.after(() => { AudGameObjResource.manager = previousManager; AudGameObjResource.backend = previousBackend; });
  AudGameObjResource.manager = null;
  AudGameObjResource.backend = new CjsWwiseSoundEngineStub();
  const player = new AudUIPlayer();
  AudGameObjResource.manager = AudioManagerWith({ enabled: true });
  const backend = WwiseSoundEngineStubWith({ GetSourcePlayPosition: () => undefined });
  AudGameObjResource.backend = backend;
  assert.equal(player.GetEventPlayPosition(17), undefined, "a broken backend result must not look like a valid -1 sentinel");
  backend.GetSourcePlayPosition = () => 0;
  assert.equal(player.GetEventPlayPosition(17), 0);
  AudGameObjResource.backend = new CjsWwiseSoundEngineStub();
  assert.equal(player.GetEventPlayPosition(17), -1);
});
