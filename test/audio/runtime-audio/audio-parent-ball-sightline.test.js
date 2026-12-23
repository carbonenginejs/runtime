// Carbon audio rows the bags lacked: AudEmitter's Py__init__ key (AudEmitter_Blue.cpp:12-16, 37), AudGameObjResource's
// parentBall (AudGameObjResource_Blue.cpp:35, cpp:364-376), and AudManager's spatialAudioRoomsEnabled (_Blue.cpp:39,
// cpp:561-591), obstructionQuery (_Blue.cpp:58, cpp:639-647, 895) and GetLastSightlineResults (_Blue.cpp:183,
// cpp:609-612; AudObstructionOcclusion.cpp:283-325).
import test from "node:test";
import assert from "node:assert/strict";
import { CjsWwiseSoundEngineStub } from "../../../npm/dist/audio/CjsWwiseSoundEngineStub.js";
import { ClassInfo } from "../../../npm/dist/blue/exposure/ClassInfo.js";
import {
  AudEmitter,
  AudGameObjResource,
  AudManager,
  AudStaticDataRepository,
  IEveObstructionQuery2
} from "../../../npm/dist/audio/index.js";
import { WwiseSoundEngineStubWith } from "../../support/audioStub.js";

/** The weak references registered on an object, as its helper holds them. */
const refsOf = target => target.__cjs === null || target.__cjs.weak === null ? [] : target.__cjs.weak._refs;

test("AudEmitter.create__Name, Carbon's Python construction Py__init__, names the emitter and exposes no __init__", () =>
{
  const info = ClassInfo.exposeToBlue(AudEmitter);
  assert.equal(info.pyMethodTable.find(method => method.name === "__init__"), undefined);

  const emitter = AudEmitter.create__Name("locator_audio_01");
  assert.equal(emitter.name, "locator_audio_01");
});

test("AudGameObjResource holds parentBall weakly and reassigns only when it changes", () =>
{
  const info = ClassInfo.exposeToBlue(AudGameObjResource);
  assert.ok(info.memberTable.some(row => row.name === "parentBall"));

  const emitter = new AudEmitter();
  const other = new AudEmitter();
  const ball = new AudEmitter();
  assert.equal(emitter.parentBall, null);

  emitter.parentBall = ball;
  other.SetParentBall(ball);
  emitter.SetParentBall(ball);
  assert.equal(emitter.GetParentBall(), ball);
  // A reassignment would leave the ball's list and join it again at the end; the same ball is skipped (cpp:366-370).
  assert.deepEqual(refsOf(ball), [ emitter._parentBall, other._parentBall ]);
  other.SetParentBall(null);

  ball.__cjs.weak.NotifyWeakRefs(ball);
  assert.equal(emitter.parentBall, null, "a ball that goes away reads as null");

  emitter.SetParentBall(ball);
  emitter.SetParentBall(null);
  assert.equal(emitter.GetParentBall(), null);
  assert.deepEqual(refsOf(ball), []);
});

test("AudManager spatialAudioRoomsEnabled stores before Enable and initializes spatial audio once enabled", () =>
{
  const repository = new AudStaticDataRepository();
  const manager = new AudManager();
  const inits = [];

  repository.Initialize({ Events: {}, SoundBanks: {}, WemFileIDs: {} });
  assert.equal(manager.spatialAudioRoomsEnabled, false);
  manager.spatialAudioRoomsEnabled = true;
  assert.equal(manager.GetSpatialAudioRoomsEnabled(), true);
  manager.spatialAudioRoomsEnabled = false;
  assert.deepEqual(inits, [], "before Enable only the setting changes (cpp:568-572)");

  AudGameObjResource.manager = manager;
  AudGameObjResource.staticDataRepository = repository;
  AudGameObjResource.backend = WwiseSoundEngineStubWith({
    Init: () => true,
    InitSpatialAudioGeometry: settings => inits.push(settings),
    LoadBank: (_name, callback) => callback(true)
  });

  try
  {
    manager.Enable();
    manager.SetSpatialAudioRoomsEnabled(true);
    assert.equal(manager.GetSpatialAudioRoomsEnabled(), true);
    assert.equal(inits.length, 1, "enabling rooms while enabled initializes spatial audio (cpp:582)");

    manager.SetSpatialAudioRoomsEnabled(false);
    assert.equal(manager.GetSpatialAudioRoomsEnabled(), false);
  }
  finally
  {
    manager.Disable();
    AudGameObjResource.manager = null;
    AudGameObjResource.staticDataRepository = null;
    AudGameObjResource.backend = new CjsWwiseSoundEngineStub();
  }
});

test("AudManager rooms enabled before Enable start spatial audio when it enables", () =>
{
  const repository = new AudStaticDataRepository();
  const manager = new AudManager();
  const inits = [];

  repository.Initialize({ Events: {}, SoundBanks: {}, WemFileIDs: {} });
  manager.spatialAudioRoomsEnabled = true;
  AudGameObjResource.manager = manager;
  AudGameObjResource.staticDataRepository = repository;
  AudGameObjResource.backend = WwiseSoundEngineStubWith({
    Init: () => true,
    InitSpatialAudioGeometry: settings => inits.push(settings),
    LoadBank: (_name, callback) => callback(true)
  });

  try
  {
    manager.Enable();
    assert.equal(manager.GetState(), "enabled");
    assert.equal(inits.length, 1, "UsesSpatialAudio covers rooms, so Enable runs EnsureSpatialAudio (cpp:985)");
  }
  finally
  {
    manager.Disable();
    AudGameObjResource.manager = null;
    AudGameObjResource.staticDataRepository = null;
    AudGameObjResource.backend = new CjsWwiseSoundEngineStub();
  }
});

test("AudManager keeps rooms off when spatial init fails while enabled", () =>
{
  const repository = new AudStaticDataRepository();
  const manager = new AudManager();

  repository.Initialize({ Events: {}, SoundBanks: {}, WemFileIDs: {} });
  AudGameObjResource.manager = manager;
  AudGameObjResource.staticDataRepository = repository;
  AudGameObjResource.backend = WwiseSoundEngineStubWith({
    Init: () => true,
    InitSpatialAudioGeometry: () => false,
    LoadBank: (_name, callback) => callback(true)
  });

  try
  {
    manager.Enable();
    manager.SetSpatialAudioRoomsEnabled(true);
    assert.equal(manager.GetSpatialAudioRoomsEnabled(), false, "a failed EnsureSpatialAudio leaves the setting off (cpp:582-586)");
  }
  finally
  {
    manager.Disable();
    AudGameObjResource.manager = null;
    AudGameObjResource.staticDataRepository = null;
    AudGameObjResource.backend = new CjsWwiseSoundEngineStub();
  }
});

test("AudManager obstructionQuery is held weakly and cleared by Disable", () =>
{
  const repository = new AudStaticDataRepository();
  const manager = new AudManager();
  const query = new IEveObstructionQuery2();

  assert.throws(() => query.QuerySightlines([ 0, 0, 0 ], [], 0, []));
  assert.equal(manager.obstructionQuery, null);
  manager.obstructionQuery = query;
  assert.equal(manager.GetObstructionQuery(), query);
  assert.equal(refsOf(query).length, 1);

  repository.Initialize({ Events: {}, SoundBanks: {}, WemFileIDs: {} });
  AudGameObjResource.manager = manager;
  AudGameObjResource.staticDataRepository = repository;
  AudGameObjResource.backend = WwiseSoundEngineStubWith({
    Init: () => true,
    LoadBank: (_name, callback) => callback(true)
  });

  try
  {
    manager.Enable();
    manager.Disable();
    assert.equal(manager.obstructionQuery, null, "Disable drops the query (cpp:895)");
    assert.deepEqual(refsOf(query), []);
  }
  finally
  {
    AudGameObjResource.manager = null;
    AudGameObjResource.staticDataRepository = null;
    AudGameObjResource.backend = new CjsWwiseSoundEngineStub();
  }
});

test("AudManager GetLastSightlineResults returns a copy, empty while the sightline pass is unported", () =>
{
  const manager = new AudManager();
  const results = manager.GetLastSightlineResults();

  assert.ok(results instanceof Map);
  assert.equal(results.size, 0);
  assert.notEqual(manager.GetLastSightlineResults(), results);
});
