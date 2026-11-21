import test from "node:test";
import assert from "node:assert/strict";
import { CjsSchema } from "../../../npm/dist/blue/schema/index.js";
import { ClassInfo } from "../../../npm/dist/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../../npm/dist/blue/schema/types/index.js";
import { EDITFLAGS } from "../../../npm/dist/global/consts/blue.js";
import { classRows } from "../../support/classRows.js";
import { getRegisteredClassName } from "../../../npm/dist/global/blueexposure/className.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import {
  AudEmitter,
  AudActionLogCB,
  AudEventCurve,
  AudEventKey,
  AudGameObjResource,
  AudGeometry,
  AudioCurveSetDriver,
  AudListener,
  AudManager,
  AudMusicPlayer,
  AudParameter,
  AudPosition,
  AudUIPlayer,
  IStretchAudio,
  SpatialAudioSettings,
  StretchAudio,
  Tr2AudioStretchAuto,
  Tr2AudioStretchBase
} from "../../../npm/dist/audio/index.js";
const { fieldRow, fieldType } = classRows(ClassInfo, carbonTypeOfEntry);


test("real Carbon audio classes are exported with their Carbon families", () =>
{
  const expectations = [
    [AudGameObjResource, "AudGameObjResource", "audio"],
    [AudActionLogCB, "AudActionLogCB", "audio"],
    [AudEmitter, "AudEmitter", "audio"],
    [AudListener, "AudListener", "audio"],
    [AudEventCurve, "AudEventCurve", "audio"],
    [AudEventKey, "AudEventKey", "audio"],
    [AudParameter, "AudParameter", "audio"],
    [AudPosition, "AudPosition", "audio"],
    [AudGeometry, "AudGeometry", "audio"],
    [SpatialAudioSettings, "SpatialAudioSettings", "audio"],
    [AudioCurveSetDriver, "AudioCurveSetDriver", "audio"],
    [AudManager, "AudManager", "audio"],
    [AudMusicPlayer, "AudMusicPlayer", "audio"],
    [AudUIPlayer, "AudUIPlayer", "audio"],
    [StretchAudio, "StretchAudio", "audio"],
    [Tr2AudioStretchBase, "Tr2AudioStretchBase", "trinityAudio"],
    [Tr2AudioStretchAuto, "Tr2AudioStretchAuto", "trinityAudio"]
  ];

  for (const [Constructor, className, family] of expectations)
  {
    assert.equal(getRegisteredClassName(Constructor), className, `${className} schema className`);
    // SpatialAudioSettings is an unexposed Carbon class (its @carbon JSDoc tag, read by the lints); exposed classes carry the Blue stamp.
    const blueStamped = ClassInfo.exposeToBlue(Constructor).blue;
    if (Constructor === SpatialAudioSettings) assert.equal(blueStamped, false);
    else assert.equal(blueStamped, true, `${className} is stamped Carbon's`);
    void family;
  }

  // Carbon base-class relationships survive generation.
  assert.ok(new AudEmitter() instanceof AudGameObjResource, "AudEmitter extends AudGameObjResource");
  assert.ok(new AudListener() instanceof AudGameObjResource, "AudListener extends AudGameObjResource");
  assert.ok(new AudMusicPlayer() instanceof AudEmitter, "AudMusicPlayer extends AudEmitter");
  assert.ok(new AudUIPlayer() instanceof AudEmitter, "AudUIPlayer extends AudEmitter");
  assert.ok(new StretchAudio() instanceof IStretchAudio, "StretchAudio extends IStretchAudio");
  assert.throws(() => new IStretchAudio().Start(), /must be implemented/);
  assert.ok(new Tr2AudioStretchAuto() instanceof Tr2AudioStretchBase, "Tr2AudioStretchAuto extends Tr2AudioStretchBase");
});


test("audio graph hydrates and round-trips headlessly", () =>
{
  // The whole point of the data layer: no AudioContext exists here.
  assert.equal(typeof globalThis.AudioContext, "undefined");

  const emitter = CjsGraph.from("AudEmitter", {
    name: "locator_audio_engine_01",
    eventPrefix: "ship_",
    scalingFactor: 2.5,
    position: [1, 2, 3]
  });
  assert.equal(emitter.name, "locator_audio_engine_01");
  assert.equal(emitter.eventPrefix, "ship_");
  assert.equal(emitter.scalingFactor, 2.5);

  const values = CjsGraph.get(emitter, { full: true, persistOnly: false });
  assert.equal(values.name, "locator_audio_engine_01");
  assert.equal(values.eventPrefix, "ship_");
  assert.equal(values.scalingFactor, 2.5);
  // position is READ in Carbon (AudGameObjResource_Blue.cpp:34): values input
  // cannot place an emitter, so it still holds the WWISE_INIT_POSITION sentinel.
  assert.equal(emitter.HasUsableWorldPosition(), false);
});

test("AudEmitter resolves authored rotation over its parent placement", () =>
{
  const emitter = new AudEmitter();
  emitter.SetPlacement([0, 0, 2], [0, 3, 1], [4, 5, 6]);

  assert.deepEqual(Array.from(emitter.front, value => value || 0), [0, 0, 1]);
  assert.deepEqual(Array.from(emitter.top, value => value || 0), [0, 1, 0]);
  assert.deepEqual(Array.from(emitter.position), [4, 5, 6]);

  const halfSqrt = Math.SQRT1_2;
  CjsGraph.set(emitter, { rotation: [0, halfSqrt, 0, halfSqrt] });

  assert.ok(Math.abs(emitter.front[0] - 1) < 1e-6);
  assert.ok(Math.abs(emitter.front[1]) < 1e-6);
  assert.ok(Math.abs(emitter.front[2]) < 1e-6);
  assert.ok(Math.abs(emitter.top[0]) < 1e-6);
  assert.ok(Math.abs(emitter.top[1] - 1) < 1e-6);
  assert.ok(Math.abs(emitter.top[2]) < 1e-6);
  assert.deepEqual(Array.from(emitter.position), [4, 5, 6]);
});


test("AudEventCurve hydrates typed AudEventKey children", () =>
{
  const curve = CjsGraph.from("AudEventCurve", {
    name: "boost",
    keys: [{ time: 0.5, value: "play_boost" }]
  });
  assert.ok(curve.keys[0] instanceof AudEventKey, "keys hydrate as AudEventKey");
  assert.equal(curve.keys[0].time, 0.5);

  const values = CjsGraph.get(curve, { full: true, persistOnly: false });
  assert.equal(values.keys[0].value, "play_boost");
});

test("Tr2AudioStretchAuto owns its three emitters and trigger methods", () =>
{
  const stretch = new Tr2AudioStretchAuto();
  assert.equal(stretch.FindEmitterByName("stretch_source_sfx"), stretch.sourceEmitter);
  assert.equal(stretch.FindEmitterByName("stretch_dest_sfx"), stretch.destinationEmitter);
  assert.equal(stretch.FindEmitterByName("stretch_mid_sfx"), stretch.stretchEmitter);
  const events = [];
  stretch.sourceEmitter.SendEvent = value => (events.push(value), 1);
  stretch.destinationEmitter.SendEvent = value => (events.push(value), 2);
  stretch.stretchEmitter.SendEvent = value => (events.push(value), 3);
  stretch.outburstEvent = "outburst";
  stretch.impactEvent = "impact";
  stretch.stretchEvent = "stretch";
  assert.equal(stretch.TriggerOutburstEvent(), 1);
  assert.equal(stretch.TriggerImpactEvent(), 2);
  assert.equal(stretch.TriggerStretchEvent(), 3);
  assert.deepEqual(events, [ "outburst", "impact", "stretch" ]);
});


test("schema canary: field metadata survives", () =>
{
  // Field metadata registers on first construction of the declaring class.
  new AudGameObjResource();
  new AudEmitter();

  assert.equal(fieldType(AudGameObjResource, "eventPrefix").kind, "wstring");
  assert.equal(fieldType(AudEmitter, "maxNormalizedValue").kind, "float32");

  // position follows Carbon's Blue mapping exactly: READ, not persisted.
  const position = fieldRow(AudGameObjResource, "position");
  assert.equal(((position.flags & EDITFLAGS.READ) !== 0), true);
  assert.notEqual(((position.flags & EDITFLAGS.PERSIST) !== 0), true);
  assert.equal(position.impl, undefined);
  // A faithful Blue field carries no impl metadata.
});
