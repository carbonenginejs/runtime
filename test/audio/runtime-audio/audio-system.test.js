import { meta, type } from "../../../npm/dist/blue/exposure/index.js";
import { ICjsGraphRoot } from "../../../npm/dist/blue/exposure/graph/ICjsGraphRoot.js";
import test from "node:test";
import { blue } from "../../../npm/dist/blue/index.js";
import assert from "node:assert/strict";
import {
  AudEmitter,
  AudGameObjResource,
  AudListener,
  AudManager,
  AudioCurveSetDriver,
  CjsAudioSystem,
  CjsSfxEngine,
} from "../../../npm/dist/audio/index.js";
import { CjsBusGraphRuntime } from "../../../npm/dist/audio/internal/CjsBusGraphRuntime.js";
import { CjsSharedBusMixer } from "../../../npm/dist/audio/internal/CjsSharedBusMixer.js";
import { CjsBusDuckingController } from "../../../npm/dist/audio/internal/CjsBusDuckingController.js";
import { wwiseFilterPercentToHz } from "../../../npm/dist/audio/internal/wwiseFilter.js";
import { FakeDynamicsCompressor, FakeAnalyser } from "../../support/webAudioNodes.js";
import { FakeAudioParam } from "../../support/fakeAudioParam.js";
import { MusicEngineWith, GlobalReadersWith, SfxControlsWith } from "../../support/audioStub.js";


function FakeContext(log)
{
  const context = {
    currentTime: 0,
    destination: { name: "destination" },
    listener: {
      positionX: FakeAudioParam(), positionY: FakeAudioParam(), positionZ: FakeAudioParam(),
      forwardX: FakeAudioParam(), forwardY: FakeAudioParam(), forwardZ: FakeAudioParam(),
      upX: FakeAudioParam(), upY: FakeAudioParam(), upZ: FakeAudioParam()
    },
    createDynamicsCompressor: FakeDynamicsCompressor,
    createAnalyser: FakeAnalyser,
    createGain()
    {
      const node = {
        gain: { ...FakeAudioParam(1), linearRampToValueAtTime: () => log.push("fade") },
        disconnected: false,
        connect: () => {},
        disconnect: () => { node.disconnected = true; },
      };

      return node;
    },
    createPanner()
    {
      const panner = {
        panningModel: "", distanceModel: "", refDistance: 1,
        positionX: FakeAudioParam(), positionY: FakeAudioParam(), positionZ: FakeAudioParam(),
        orientationX: FakeAudioParam(), orientationY: FakeAudioParam(), orientationZ: FakeAudioParam(),
        connect: () => {}, disconnect: () => {}
      };
      log.push(panner);
      return panner;
    },
    createBufferSource()
    {
      const source = {
        disconnect() {},
        buffer: null, loop: false, onended: null,
        connect: () => {},
        start: time =>
        {
          context.currentTime = time;
          log.push("start");
        },
        stop: () => { log.push("stop"); if (source.onended) source.onended(); }
      };
      log.push(source);
      return source;
    }
  };
  return context;
}

function MixerBus(overrides = {})
{
  return {
    type: "audio-bus",
    channelConfig: { raw: 0 },
    positioning: {
      flags: 0,
      overrideParent: false,
      listenerRelative: false,
      pannerType: 0,
      positionType: 0,
    },
    hdr: {
      flags: 0,
      enabled: false,
      exponentialRelease: false,
    },
    bypassAllEffects: false,
    userAuxSends: [],
    effects: [],
    requiresProcessing: [],
    ...overrides,
  };
}

function MixerCatalog()
{
  return {
    schemaVersion: 1,
    effects: {},
    buses: {
      "1": MixerBus(),
      "500": MixerBus({ parentBusId: "1" }),
      "600": MixerBus({ parentBusId: "1" }),
    },
    routes: [
      {
        outputBusId: "500",
        busPathIds: [ "500", "1" ],
        userAuxSends: [],
      },
      {
        outputBusId: "600",
        busPathIds: [ "600", "1" ],
        userAuxSends: [],
      },
    ],
    sfxRoutes: { "100": 0, "101": 1 },
    musicRoutes: { "200": 0 },
  };
}

function ParametricEqParameters({
  bands = [
    { type: 6, gain: -13, frequency: 120, q: 5, enabled: true },
    { type: 0, gain: 0, frequency: 8000, q: 0.707, enabled: false },
    { type: 5, gain: 3, frequency: 12000, q: 1, enabled: true },
  ],
  outputGainDb = -6,
  processLfe = 1,
} = {})
{
  const bytes = new Uint8Array(56);
  const view = new DataView(bytes.buffer);
  let at = 0;

  for (const band of bands)
  {
    view.setUint32(at, band.type, true);
    view.setFloat32(at + 4, band.gain, true);
    view.setFloat32(at + 8, band.frequency, true);
    view.setFloat32(at + 12, band.q, true);
    view.setUint8(at + 16, band.enabled ? 1 : 0);
    at += 17;
  }
  view.setFloat32(at, outputGainDb, true);
  view.setUint8(at + 4, processLfe);
  return bytes;
}

function GraphParametricEq(bytes = ParametricEqParameters())
{
  return {
    type: "effect-share-set",
    pluginId: 0x00690003,
    parameterByteLength: bytes.byteLength,
    parametersBase64: Buffer.from(bytes).toString("base64"),
    media: [],
    controls: {
      rtpcCount: 0,
      statePropertyCount: 0,
      stateGroupCount: 0,
      propertyValueCount: 0,
    },
  };
}

function MeterParameters({
  applyDownstreamVolume = 0,
  gameParameterId = 0,
} = {})
{
  const bytes = new Uint8Array(28);
  const view = new DataView(bytes.buffer);

  view.setFloat32(0, 0, true);
  view.setFloat32(4, 0.3, true);
  view.setFloat32(8, -48, true);
  view.setFloat32(12, 0, true);
  view.setFloat32(16, 0, true);
  view.setUint8(20, 0);
  view.setUint8(21, 0);
  view.setUint8(22, 0);
  view.setUint8(23, applyDownstreamVolume);
  view.setUint32(24, gameParameterId, true);
  return bytes;
}

function GraphMeter(bytes = MeterParameters())
{
  return {
    ...GraphParametricEq(bytes),
    pluginId: 0x00810003,
  };
}

function DelayParameters({
  delayTimeSeconds = 1,
  feedbackPercent = 45,
  wetDryMixPercent = 75,
  outputGainDb = -6,
  feedbackEnabled = 1,
  processLfe = 1,
} = {})
{
  const bytes = new Uint8Array(18);
  const view = new DataView(bytes.buffer);

  view.setFloat32(0, delayTimeSeconds, true);
  view.setFloat32(4, feedbackPercent, true);
  view.setFloat32(8, wetDryMixPercent, true);
  view.setFloat32(12, outputGainDb, true);
  view.setUint8(16, feedbackEnabled);
  view.setUint8(17, processLfe);
  return bytes;
}

function GraphDelay(bytes = DelayParameters())
{
  return {
    ...GraphParametricEq(bytes),
    type: "effect-custom",
    pluginId: 0x006a0003,
  };
}

function DynamicsParameters({
  thresholdDb = -18,
  ratio = 20.1,
  attackOrLookaheadSeconds = 0.03,
  releaseSeconds = 0.25,
  outputGainDb = 3,
  processLfe = 1,
  channelLink = 1,
} = {})
{
  const bytes = new Uint8Array(22);
  const view = new DataView(bytes.buffer);

  view.setFloat32(0, thresholdDb, true);
  view.setFloat32(4, ratio, true);
  view.setFloat32(8, attackOrLookaheadSeconds, true);
  view.setFloat32(12, releaseSeconds, true);
  view.setFloat32(16, outputGainDb, true);
  view.setUint8(20, processLfe);
  view.setUint8(21, channelLink);
  return bytes;
}

function GraphDynamics(pluginId, bytes = DynamicsParameters())
{
  return {
    ...GraphParametricEq(bytes),
    pluginId,
  };
}

function AddGraphDynamics(catalog, busId, effectId, slotIndex, pluginId, bytes)
{
  catalog.effects[effectId] = GraphDynamics(pluginId, bytes);
  catalog.buses[busId].effects.push({
    slotIndex,
    effectId,
    bypass: false,
    shareSet: true,
    rendered: false,
  });
  catalog.buses[busId].requiresProcessing = [ "effects" ];
}

function AddGraphEffect(catalog, busId, effectId, slotIndex, bytes)
{
  catalog.effects[effectId] = GraphParametricEq(bytes);
  catalog.buses[busId].effects.push({
    slotIndex,
    effectId,
    bypass: false,
    shareSet: true,
    rendered: false,
  });
  catalog.buses[busId].requiresProcessing = [ "effects" ];
}

function AddGraphMeter(catalog, busId, effectId, bytes = MeterParameters())
{
  catalog.effects[effectId] = GraphMeter(bytes);
  catalog.buses[busId].effects.push({
    slotIndex: 0,
    effectId,
    bypass: false,
    shareSet: true,
    rendered: false,
  });
  catalog.buses[busId].requiresProcessing = [ "effects" ];
}

function AddGraphDelay(catalog, busId, effectId, bytes = DelayParameters())
{
  catalog.effects[effectId] = GraphDelay(bytes);
  catalog.buses[busId].effects.push({
    slotIndex: 0,
    effectId,
    bypass: false,
    shareSet: false,
    rendered: false,
  });
  catalog.buses[busId].requiresProcessing = [ "effects" ];
}

function StaticAuxSend(targetBusId, overrides = {})
{
  return {
    slotIndex: 0,
    targetBusId,
    gainDb: 0,
    lowPass: 0,
    highPass: 0,
    dynamic: false,
    ...overrides,
  };
}

function AddSilentAuxReturn(catalog)
{
  catalog.effects["920"] = GraphParametricEq();
  catalog.buses["700"] = MixerBus({
    type: "auxiliary-bus",
    parentBusId: "800",
    positioning: {
      flags: 1,
      overrideParent: true,
      listenerRelative: false,
      pannerType: 0,
      positionType: 0,
    },
    hdr: {
      flags: 2,
      enabled: false,
      exponentialRelease: true,
    },
    effects: [ {
      slotIndex: 0,
      effectId: "920",
      bypass: true,
      shareSet: true,
      rendered: false,
    } ],
    requiresProcessing: [ "auxiliary-bus" ],
  });
  catalog.buses["800"] = MixerBus({
    parentBusId: "1",
    busVolumeDb: -96,
  });
  catalog.buses["1"].requiresProcessing = [ "rtpc", "state" ];
  return {
    busRtpcs: {
      schemaVersion: 2,
      buses: {
        "1": [ {
          curveId: 78,
          property: "bus-volume",
          rtpc: "volume_master",
          defaultValue: 1,
          scaling: 2,
          points: [
            { x: 0, value: -1, interpolation: 4 },
            { x: 1, value: 0, interpolation: 4 },
          ],
        } ],
      },
    },
    busStates: {
      schemaVersion: 2,
      buses: {
        "1": [ {
          group: "damp_master",
          groupId: "10",
          syncType: 0,
          effectiveSyncType: 0,
          states: [ {
            stateId: "20",
            state: "on",
            gainDb: -200,
          } ],
        } ],
      },
    },
  };
}

function AddAudibleAuxReturn(catalog, gainDb = -14)
{
  catalog.buses["700"] = MixerBus({
    type: "auxiliary-bus",
    parentBusId: "1",
    requiresProcessing: [ "auxiliary-bus" ],
  });
  catalog.routes[0].userAuxSends = [ StaticAuxSend("700", { gainDb }) ];
}

function SharedControlReaders({ rtpc, state } = {})
{
  return GlobalReadersWith({
    getGlobalRTPC: () => rtpc,
    getGlobalStatePropertyWeights: () => state === undefined
      ? []
      : [ { state, weight: 1 } ],
  });
}

function MixerContext()
{
  const context = {
    sampleRate: 48000,
    currentTime: 0,
    destination: { name: "destination" },
    delays: [],
    gains: [],
    filters: [],
    compressors: [],
    createGain()
    {
      const gain = FakeAudioParam(1, () => context.currentTime);
      const node = {
        gain,
        connectedTo: null,
        disconnected: false,
        connect(target)
        {
          node.connectedTo = target;
          node.connections.push(target);
        },
        disconnect()
        {
          node.disconnected = true;
        },
      };

      node.connections = [];
      context.gains.push(node);
      return node;
    },
    createDelay(maxDelayTime)
    {
      const node = {
        maxDelayTime,
        delayTime: { value: 0 },
        connectedTo: null,
        connections: [],
        disconnected: false,
        connect(target)
        {
          node.connectedTo = target;
          node.connections.push(target);
        },
        disconnect()
        {
          node.disconnected = true;
        },
      };

      context.delays.push(node);
      return node;
    },
    createBiquadFilter()
    {
      const frequency = FakeAudioParam(0, () => context.currentTime);
      const node = {
        type: "",
        frequency,
        Q: { value: 1 },
        gain: { value: 0 },
        connectedTo: null,
        disconnected: false,
        connect(target)
        {
          node.connectedTo = target;
          node.connections.push(target);
        },
        disconnect()
        {
          node.disconnected = true;
        },
      };

      node.connections = [];
      context.filters.push(node);
      return node;
    },
    createDynamicsCompressor()
    {
      const node = {
        threshold: { value: 0 },
        knee: { value: 30 },
        ratio: { value: 12 },
        attack: { value: 0.003 },
        release: { value: 0.25 },
        connectedTo: null,
        connections: [],
        disconnected: false,
        connect(target)
        {
          node.connectedTo = target;
          node.connections.push(target);
        },
        disconnect()
        {
          node.disconnected = true;
        },
      };

      context.compressors.push(node);
      return node;
    },
  };

  return context;
}

test("shared Bus graph runtime resolves stable SFX and music route handles", () =>
{
  const route = Object.freeze({
    outputBusId: "500",
    busPathIds: Object.freeze([ "500", "1" ]),
    userAuxSends: Object.freeze([]),
    authoredBusVolumeDb: -6,
  });
  const runtime = new CjsBusGraphRuntime({
    schemaVersion: 1,
    routes: Object.freeze([ route ]),
    sfxRoutes: Object.freeze({ "100": 0 }),
    musicRoutes: Object.freeze({ "200": 0 }),
  });
  const projection = {
    outputBusId: "500",
    busPathIds: [ "500", "1" ],
    authoredBusVolumeDb: -6,
  };
  const sfx = runtime.ResolveSfxRoute("100", projection);
  const music = runtime.ResolveMusicRoute("200", projection);

  assert.equal(sfx, music);
  assert.equal(sfx.index, 0);
  assert.equal(sfx.route, route);
  assert.equal(runtime.ResolveSfxRoute("101"), null);
  assert.throws(
    () => runtime.ResolveMusicRoute("200", {
      ...projection,
      busPathIds: [ "500" ],
    }),
    /dry route disagrees/u,
  );
  runtime.Dispose();
  runtime.Dispose();
  assert.equal(runtime.ResolveSfxRoute("100", projection), null);
});

test("strict shared Bus mixer shares effect-free ancestry without merging categories", () =>
{
  const context = MixerContext();
  const catalog = MixerCatalog();
  const runtime = new CjsBusGraphRuntime(catalog);
  const mixer = new CjsSharedBusMixer({
    context,
    runtime,
    destination: context.destination,
  });
  const routeA = runtime.ResolveSfxRoute("100");
  const routeAMusic = runtime.ResolveMusicRoute("200");
  const routeB = runtime.ResolveSfxRoute("101");
  const sfxA = mixer.GetInput(routeA, "sfx");
  const musicA = mixer.GetInput(routeAMusic, "music");
  const sfxB = mixer.GetInput(routeB, "sfx");

  assert.equal(routeAMusic, routeA);
  assert.equal(mixer.GetInput(routeA, "sfx"), sfxA);
  assert.notEqual(sfxA, musicA, "category sliders remain before the shared mix");
  assert.notEqual(sfxA, sfxB, "distinct routes retain distinct entry nodes");
  assert.equal(sfxA.connectedTo, musicA.connectedTo);
  assert.notEqual(sfxA.connectedTo, sfxB.connectedTo);
  assert.equal(sfxA.connectedTo.connectedTo, sfxB.connectedTo.connectedTo);
  assert.equal(sfxA.connectedTo.connectedTo.connectedTo, context.destination);

  mixer.SetCategoryVolume("sfx", 0.25);
  assert.equal(sfxA.gain.value, 0.25);
  assert.equal(sfxB.gain.value, 0.25);
  assert.equal(musicA.gain.value, 1);

  const nodes = [ ...context.gains ];

  mixer.Dispose();
  mixer.Dispose();
  assert.ok(nodes.every(node => node.disconnected));
  assert.equal(mixer.GetInput(routeA, "sfx"), null);
});

test("shared Bus dynamics remain strict unless Web Audio approximation is explicit", () =>
{
  const catalog = MixerCatalog();

  AddGraphDynamics(catalog, "500", "940", 0, 0x006c0003);
  AddGraphDynamics(
    catalog,
    "500",
    "930",
    1,
    0x006e0003,
    DynamicsParameters({
      thresholdDb: -1,
      ratio: 10,
      attackOrLookaheadSeconds: 0.01,
      releaseSeconds: 0.1,
      outputGainDb: 0,
    }),
  );
  const runtime = new CjsBusGraphRuntime(catalog);
  const strictContext = MixerContext();
  const strict = new CjsSharedBusMixer({
    context: strictContext,
    runtime,
    destination: strictContext.destination,
  });

  assert.equal(strict.GetInput(runtime.ResolveSfxRoute("100"), "sfx"), null);
  assert.equal(strictContext.gains.length, 0);
  assert.equal(strictContext.compressors.length, 0);

  const context = MixerContext();
  const approximate = new CjsSharedBusMixer({
    context,
    runtime,
    destination: context.destination,
    wwiseDynamics: "approximate-web-audio",
  });
  const input = approximate.GetInput(
    runtime.ResolveSfxRoute("100"),
    "sfx",
  );

  assert.ok(input);
  assert.equal(context.compressors.length, 2);
  assert.equal(context.delays.length, 1);
  assert.equal(context.compressors[0].ratio.value, 20);
  assert.equal(context.compressors[0].connectedTo, context.gains[2]);
  assert.equal(context.gains[2].connectedTo, context.compressors[1]);
  assert.equal(context.compressors[1].connectedTo, context.gains[3]);
  assert.equal(context.gains[3].connectedTo, context.delays[0]);
  assert.throws(() => new CjsSharedBusMixer({
    context,
    runtime,
    destination: context.destination,
    wwiseDynamics: "approximate",
  }), /Unsupported Wwise dynamics realization mode/u);
});

test("shared Bus Meter telemetry and voice limits require independent opt-ins", () =>
{
  const catalog = MixerCatalog();

  AddGraphMeter(
    catalog,
    "500",
    "910",
    MeterParameters({ gameParameterId: 1312763804 }),
  );
  catalog.buses["500"].requiresProcessing.push("voice-limits");
  const runtime = new CjsBusGraphRuntime(catalog);

  for (const options of [
    {},
    { wwiseMeterFeedback: "omit-telemetry" },
    { wwiseVoiceLimits: "ignore" },
  ])
  {
    const context = MixerContext();
    const mixer = new CjsSharedBusMixer({
      context,
      runtime,
      destination: context.destination,
      ...options,
    });

    assert.equal(
      mixer.GetInput(runtime.ResolveSfxRoute("100"), "sfx"),
      null,
    );
    assert.equal(context.gains.length, 0);
  }

  const context = MixerContext();
  const mixer = new CjsSharedBusMixer({
    context,
    runtime,
    destination: context.destination,
    wwiseMeterFeedback: "omit-telemetry",
    wwiseVoiceLimits: "ignore",
  });

  assert.ok(mixer.GetInput(runtime.ResolveSfxRoute("100"), "sfx"));
  assert.equal(context.gains.length, 3, "omitted Meter allocates no DSP node");
  assert.throws(() => new CjsSharedBusMixer({
    context,
    runtime,
    destination: context.destination,
    wwiseMeterFeedback: "omit",
  }), /Unsupported Wwise Meter feedback mode/u);
  assert.throws(() => new CjsSharedBusMixer({
    context,
    runtime,
    destination: context.destination,
    wwiseVoiceLimits: "approximate",
  }), /Unsupported Wwise voice-limit mode/u);
});

test("strict shared Bus mixer admits complete distributed controls only on transparent paths", () =>
{
  const catalog = MixerCatalog();

  AddGraphMeter(catalog, "500", "910");
  catalog.buses["500"].positioning = {
    flags: 1,
    overrideParent: true,
    listenerRelative: false,
    pannerType: 0,
    positionType: 0,
  };
  catalog.buses["500"].hdr = {
    flags: 2,
    enabled: false,
    exponentialRelease: true,
  };
  catalog.buses["500"].requiresProcessing = [
    "ducking",
    "effects",
    "rtpc",
    "state",
  ];
  const busRtpcs = {
    schemaVersion: 1,
    buses: {
      "500": [ {
        rtpc: "volume",
        defaultValue: 1,
        points: [ { x: 0, value: 0, interpolation: 4 } ],
      } ],
    },
  };
  const busStates = {
    schemaVersion: 2,
    buses: {
      "500": [ {
        group: "mode",
        groupId: "10",
        syncType: 0,
        effectiveSyncType: 0,
        states: [ { stateId: "20", state: "on", gainDb: -6 } ],
      } ],
    },
  };
  const busDuckingController = new CjsBusDuckingController({
    schemaVersion: 1,
    sources: {
      "500": {
        recoveryMs: 0,
        maxDuckVolumeDb: -12,
        targets: [ {
          targetBusId: "1",
          volumeDb: -6,
          fadeOutMs: 0,
          fadeInMs: 0,
          curve: 4,
          targetProperty: "bus-volume",
        } ],
      },
    },
  });
  const runtime = new CjsBusGraphRuntime(catalog);
  for (const controls of [
    { busRtpcs, busStates },
    { busRtpcs, busDuckingController },
    { busStates, busDuckingController },
  ])
  {
    const incompleteContext = MixerContext();
    const missingControls = new CjsSharedBusMixer({
      context: incompleteContext,
      runtime,
      destination: incompleteContext.destination,
      ...controls,
    });

    assert.equal(missingControls.GetInput(
      runtime.ResolveSfxRoute("100"),
      "sfx",
    ), null);
    assert.equal(
      incompleteContext.gains.length,
      0,
      "each incomplete control catalog allocates nothing",
    );
  }
  const context = MixerContext();

  const mixer = new CjsSharedBusMixer({
    context,
    runtime,
    destination: context.destination,
    busRtpcs,
    busStates,
    busDuckingController,
    globalReaders: SharedControlReaders(),
  });

  assert.ok(mixer.GetInput(runtime.ResolveSfxRoute("100"), "sfx"));
  assert.equal(context.filters.length, 0, "Meter remains audio-transparent");

  const eqContext = MixerContext();
  const eqCatalog = structuredClone(catalog);

  AddGraphEffect(eqCatalog, "500", "900", 1, ParametricEqParameters());
  eqCatalog.buses["500"].requiresProcessing = [
    "ducking",
    "effects",
    "rtpc",
    "state",
  ];
  const eqRuntime = new CjsBusGraphRuntime(eqCatalog);
  const blockedEq = new CjsSharedBusMixer({
    context: eqContext,
    runtime: eqRuntime,
    destination: eqContext.destination,
    busRtpcs,
    busStates,
    busDuckingController,
  });

  assert.equal(blockedEq.GetInput(eqRuntime.ResolveSfxRoute("100"), "sfx"), null);
  assert.equal(eqContext.gains.length, 0);
  assert.equal(eqContext.filters.length, 0);
});

test("shared Bus faders own exact post-effect static, RTPC, and State gain", () =>
{
  const context = MixerContext();
  const catalog = MixerCatalog();

  AddGraphEffect(catalog, "500", "900", 0, ParametricEqParameters({
    bands: [
      { type: 6, gain: -13, frequency: 120, q: 5, enabled: true },
      { type: 0, gain: 0, frequency: 8000, q: 1, enabled: false },
      { type: 0, gain: 0, frequency: 8000, q: 1, enabled: false },
    ],
    outputGainDb: 0,
  }));
  catalog.buses["500"].busVolumeDb = -6;
  catalog.buses["500"].requiresProcessing = [ "effects", "rtpc", "state" ];
  catalog.routes[0].authoredBusVolumeDb = -6;
  const busRtpcs = {
    schemaVersion: 2,
    buses: {
      "500": [ {
        curveId: 78,
        property: "bus-volume",
        rtpc: "mix",
        defaultValue: 1,
        scaling: 2,
        points: [
          { x: 0, value: -1, interpolation: 4 },
          { x: 1, value: 0, interpolation: 4 },
        ],
      } ],
    },
  };
  const busStates = {
    schemaVersion: 2,
    buses: {
      "500": [ {
        group: "mode",
        groupId: "10",
        syncType: 0,
        effectiveSyncType: 0,
        states: [ { stateId: "20", state: "on", gainDb: -3 } ],
      } ],
    },
  };
  let rtpc = 0.5;
  let state = "on";
  const readers = GlobalReadersWith({
    getGlobalRTPC: () => rtpc,
    getGlobalRTPCTransitionBoundaries: () => [ 2 ],
    getGlobalStatePropertyWeights: () => [ { state, weight: 1 } ],
  });
  const runtime = new CjsBusGraphRuntime(catalog);
  const missingContext = MixerContext();
  const missingReaders = new CjsSharedBusMixer({
    context: missingContext,
    runtime,
    destination: missingContext.destination,
    busRtpcs,
    busStates,
  });

  assert.equal(missingReaders.GetInput(runtime.ResolveSfxRoute("100"), "sfx"), null);
  assert.equal(missingContext.gains.length, 0);

  const mixer = new CjsSharedBusMixer({
    context,
    runtime,
    destination: context.destination,
    busRtpcs,
    busStates,
    globalReaders: readers,
  });
  const sfxEntry = mixer.GetInput(runtime.ResolveSfxRoute("100"), "sfx");
  const musicEntry = mixer.GetInput(runtime.ResolveMusicRoute("200"), "music");
  const busInput = sfxEntry.connectedTo;
  const effect = busInput.connectedTo;
  const fader = effect.connectedTo;
  const rootInput = fader.connectedTo;
  const expectedDb = -6 + 20 * Math.log10(0.5) - 3;

  assert.equal(musicEntry.connectedTo, busInput, "SFX and music share one physical Bus");
  assert.equal(context.filters.length, 1);
  assert.equal(effect.type, "peaking");
  assert.ok(Math.abs(fader.gain.value - 10 ** (expectedDb / 20)) < 1e-12);
  assert.equal(fader.gain.curves.length, 1);
  assert.deepEqual(fader.gain.curves[0].slice(1), [ 0, 2 ]);
  assert.equal(rootInput.connectedTo, context.destination);

  context.currentTime = 0.5;
  rtpc = 1;
  state = "off";
  mixer.RefreshBusFaders();
  assert.ok(Math.abs(fader.gain.value - 10 ** (-6 / 20)) < 1e-12);
  assert.equal(fader.gain.sets.at(-1)[1], 0.5);

  const nodes = [ ...context.gains ];

  mixer.Dispose();
  assert.ok(nodes.every(node => node.disconnected));
});

test("shared Bus faders reject route aggregate disagreement before allocation", () =>
{
  const context = MixerContext();
  const catalog = MixerCatalog();

  catalog.buses["500"].busVolumeDb = -6;
  catalog.routes[0].authoredBusVolumeDb = -5;
  const runtime = new CjsBusGraphRuntime(catalog);
  const mixer = new CjsSharedBusMixer({
    context,
    runtime,
    destination: context.destination,
  });

  assert.equal(mixer.GetInput(runtime.ResolveSfxRoute("100"), "sfx"), null);
  assert.equal(context.gains.length, 0);
});

test("shared Bus Voice Volume RTPC routes qualify only for SFX", () =>
{
  const context = MixerContext();
  const catalog = MixerCatalog();

  AddGraphMeter(catalog, "500", "910");
  catalog.buses["500"].requiresProcessing = [ "effects", "rtpc" ];
  const runtime = new CjsBusGraphRuntime(catalog);
  const mixer = new CjsSharedBusMixer({
    context,
    runtime,
    destination: context.destination,
    busRtpcs: {
      schemaVersion: 2,
      buses: {
        "500": [ {
          curveId: 78,
          property: "voice-volume",
          rtpc: "advanced_settings_atmosphere",
          defaultValue: 1,
          scaling: 2,
          points: [
            { x: 0, value: -1, interpolation: 4 },
            { x: 1, value: 0, interpolation: 4 },
          ],
        } ],
      },
    },
  });

  assert.equal(
    mixer.GetInput(runtime.ResolveMusicRoute("200"), "music"),
    null,
  );
  assert.equal(context.gains.length, 0, "music rejection allocates nothing");
  assert.ok(mixer.GetInput(runtime.ResolveSfxRoute("100"), "sfx"));
  assert.equal(context.filters.length, 0, "feedback-free Meter is omitted");
});

test("strict shared Bus controls cannot cross an audible effect on another Bus", () =>
{
  for (const [ controlBusId, effectBusId ] of [
    [ "500", "1" ],
    [ "1", "500" ],
  ])
  {
    const context = MixerContext();
    const catalog = MixerCatalog();

    catalog.buses[controlBusId].requiresProcessing = [ "state" ];
    AddGraphEffect(
      catalog,
      effectBusId,
      "900",
      0,
      ParametricEqParameters(),
    );
    const runtime = new CjsBusGraphRuntime(catalog);
    const mixer = new CjsSharedBusMixer({
      context,
      runtime,
      destination: context.destination,
      busStates: {
        schemaVersion: 2,
        buses: {
          [controlBusId]: [ {
            group: "mode",
            groupId: "10",
            syncType: 0,
            effectiveSyncType: 0,
            states: [ { stateId: "20", state: "on", lowPass: 50 } ],
          } ],
        },
      },
    });

    assert.equal(mixer.GetInput(runtime.ResolveSfxRoute("100"), "sfx"), null);
    assert.equal(context.gains.length, 0);
    assert.equal(context.filters.length, 0);
  }
});

test("opt-in Peak Limiter admits only strict descendant route controls", () =>
{
  for (const [ controlBusId, effectBusId, admitted ] of [
    [ "500", "1", true ],
    [ "1", "500", false ],
    [ "500", "500", false ],
  ])
  {
    const context = MixerContext();
    const catalog = MixerCatalog();

    catalog.buses[controlBusId].requiresProcessing = [ "state" ];
    AddGraphDynamics(
      catalog,
      effectBusId,
      "930",
      0,
      0x006e0003,
      DynamicsParameters({
        thresholdDb: -1,
        ratio: 10,
        attackOrLookaheadSeconds: 0.01,
        releaseSeconds: 0.1,
        outputGainDb: 0,
      }),
    );
    const runtime = new CjsBusGraphRuntime(catalog);
    const mixer = new CjsSharedBusMixer({
      context,
      runtime,
      destination: context.destination,
      wwiseDynamics: "approximate-web-audio",
      busStates: {
        schemaVersion: 2,
        buses: {
          [controlBusId]: [ {
            group: "mode",
            groupId: "10",
            syncType: 0,
            effectiveSyncType: 0,
            states: [ { stateId: "20", state: "on", highPass: 50 } ],
          } ],
        },
      },
    });
    const input = mixer.GetInput(
      runtime.ResolveSfxRoute("100"),
      "sfx",
    );

    assert.equal(Boolean(input), admitted);
    assert.equal(context.compressors.length, admitted ? 1 : 0);
  }
});

test("strict shared Bus mixer treats duck targets as route controls", () =>
{
  const context = MixerContext();
  const catalog = MixerCatalog();

  AddGraphEffect(catalog, "500", "900", 0, ParametricEqParameters());
  catalog.buses["600"].requiresProcessing = [ "ducking" ];
  const runtime = new CjsBusGraphRuntime(catalog);
  const busDuckingController = new CjsBusDuckingController({
    schemaVersion: 1,
    sources: {
      "600": {
        recoveryMs: 0,
        maxDuckVolumeDb: -12,
        targets: [ {
          targetBusId: "500",
          volumeDb: -6,
          fadeOutMs: 0,
          fadeInMs: 0,
          curve: 4,
          targetProperty: "bus-volume",
        } ],
      },
    },
  });
  const mixer = new CjsSharedBusMixer({
    context,
    runtime,
    destination: context.destination,
    busDuckingController,
  });

  assert.equal(mixer.GetInput(runtime.ResolveSfxRoute("100"), "sfx"), null);
  assert.equal(context.gains.length, 0);
  assert.equal(context.filters.length, 0);
});

test("strict shared Bus mixer realizes one ordered Parametric EQ chain per Bus", () =>
{
  const context = MixerContext();
  const catalog = MixerCatalog();
  const rootBytes = ParametricEqParameters({
    bands: [
      { type: 1, gain: 0, frequency: 60, q: 0.5, enabled: true },
      { type: 0, gain: 0, frequency: 8000, q: 1, enabled: false },
      { type: 0, gain: 0, frequency: 8000, q: 1, enabled: false },
    ],
    outputGainDb: 0,
  });

  AddGraphMeter(catalog, "500", "910");
  AddGraphEffect(catalog, "500", "900", 1, ParametricEqParameters());
  AddGraphEffect(catalog, "1", "901", 0, rootBytes);
  const runtime = new CjsBusGraphRuntime(catalog);
  const mixer = new CjsSharedBusMixer({
    context,
    runtime,
    destination: context.destination,
  });
  const routeA = runtime.ResolveSfxRoute("100");
  const routeAMusic = runtime.ResolveMusicRoute("200");
  const routeB = runtime.ResolveSfxRoute("101");
  const sfxA = mixer.GetInput(routeA, "sfx");
  const musicA = mixer.GetInput(routeAMusic, "music");
  const sfxB = mixer.GetInput(routeB, "sfx");
  const bus500 = sfxA.connectedTo;
  const firstBand = bus500.connectedTo;
  const secondBand = firstBand.connectedTo;
  const outputGain = secondBand.connectedTo;
  const rootBus = outputGain.connectedTo;
  const rootBand = rootBus.connectedTo;

  assert.equal(musicA.connectedTo, bus500);
  assert.notEqual(sfxB.connectedTo, bus500);
  assert.equal(sfxB.connectedTo.connectedTo, rootBus);
  assert.equal(firstBand.type, "peaking");
  assert.equal(secondBand.type, "highshelf");
  assert.ok(Math.abs(outputGain.gain.value - 10 ** (-6 / 20)) < 1e-12);
  assert.equal(rootBand.type, "highpass");
  assert.equal(rootBand.connectedTo, context.destination);
  assert.equal(context.filters.length, 3, "each shared Bus EQ is allocated once");

  mixer.Dispose();
  assert.ok(context.filters.every(filter => filter.disconnected));
  assert.equal(outputGain.disconnected, true);
});

test("strict shared Bus EQ qualification fails before allocating partial nodes", () =>
{
  const mutations = [
    catalog => { catalog.effects["900"].type = "unsupported-effect"; },
    catalog => { catalog.effects["900"].pluginId = 0x006c0003; },
    catalog => { catalog.effects["900"].controls.rtpcCount = 1; },
    catalog => { catalog.effects["900"].media.push({ index: 0, sourceId: "10" }); },
    catalog => { catalog.buses["500"].effects[0].rendered = true; },
    catalog => { catalog.buses["500"].requiresProcessing.push("state"); },
    catalog =>
    {
      const bytes = ParametricEqParameters({ processLfe: 0 });
      catalog.effects["900"].parametersBase64 = Buffer.from(bytes).toString("base64");
    },
  ];

  for (const mutate of mutations)
  {
    const context = MixerContext();
    const catalog = MixerCatalog();

    AddGraphEffect(catalog, "500", "900", 0, ParametricEqParameters());
    mutate(catalog);
    const runtime = new CjsBusGraphRuntime(catalog);
    const mixer = new CjsSharedBusMixer({
      context,
      runtime,
      destination: context.destination,
    });

    assert.equal(mixer.GetInput(runtime.ResolveSfxRoute("100"), "sfx"), null);
    assert.equal(context.gains.length, 0);
    assert.equal(context.filters.length, 0);
  }
});

test("strict shared Bus mixer realizes one static Wwise Delay per Bus", () =>
{
  const context = MixerContext();
  const catalog = MixerCatalog();

  AddGraphDelay(catalog, "500", "920");
  const runtime = new CjsBusGraphRuntime(catalog);
  const mixer = new CjsSharedBusMixer({
    context,
    runtime,
    destination: context.destination,
  });
  const sfx = mixer.GetInput(runtime.ResolveSfxRoute("100"), "sfx");
  const music = mixer.GetInput(runtime.ResolveMusicRoute("200"), "music");
  const busInput = sfx.connectedTo;
  const delayInput = busInput.connectedTo;
  const delay = context.delays[0];
  const [ dry, wet, output, feedback ] = context.gains.slice(3, 7);

  assert.equal(music.connectedTo, busInput, "the physical Delay is shared");
  assert.equal(delay.maxDelayTime, 1);
  assert.equal(delay.delayTime.value, 1);
  assert.deepEqual(delayInput.connections, [ dry, delay ]);
  assert.equal(dry.gain.value, 0.25);
  assert.equal(wet.gain.value, 0.75);
  assert.deepEqual(delay.connections, [ wet, feedback ]);
  assert.equal(feedback.gain.value, 0.45);
  assert.ok(Math.abs(output.gain.value - 10 ** (-6 / 20)) < 1e-12);
  assert.equal(output.connectedTo.connectedTo, context.destination);

  mixer.Dispose();
  assert.equal(delay.disconnected, true);
  assert.ok(context.gains.every(gain => gain.disconnected));
});

test("strict shared Bus Delay rejects action-controlled and malformed paths atomically", () =>
{
  for (const mutate of [
    value => { value.buses["500"].busVolumeActionControlled = true; },
    value =>
    {
      value.effects["920"].parametersBase64 = Buffer.from(
        DelayParameters({ wetDryMixPercent: 101 }),
      ).toString("base64");
    },
  ])
  {
    const context = MixerContext();
    const catalog = MixerCatalog();

    AddGraphDelay(catalog, "500", "920");
    mutate(catalog);
    const runtime = new CjsBusGraphRuntime(catalog);
    const mixer = new CjsSharedBusMixer({
      context,
      runtime,
      destination: context.destination,
    });

    assert.equal(mixer.GetInput(runtime.ResolveSfxRoute("100"), "sfx"), null);
    assert.equal(context.gains.length, 0);
    assert.equal(context.delays.length, 0);
    assert.equal(context.filters.length, 0);
  }
});

test("strict shared Bus mixer omits only feedback-free Wwise Meter telemetry", () =>
{
  const context = MixerContext();
  const catalog = MixerCatalog();

  AddGraphMeter(catalog, "500", "910");
  const runtime = new CjsBusGraphRuntime(catalog);
  const mixer = new CjsSharedBusMixer({
    context,
    runtime,
    destination: context.destination,
  });

  assert.ok(mixer.GetInput(runtime.ResolveSfxRoute("100"), "sfx"));
  assert.equal(context.filters.length, 0, "Meter telemetry allocates no DSP node");

  const downstreamContext = MixerContext();
  const downstreamCatalog = MixerCatalog();

  AddGraphMeter(
    downstreamCatalog,
    "500",
    "910",
    MeterParameters({ applyDownstreamVolume: 1 }),
  );
  const downstreamRuntime = new CjsBusGraphRuntime(downstreamCatalog);
  const downstreamMixer = new CjsSharedBusMixer({
    context: downstreamContext,
    runtime: downstreamRuntime,
    destination: downstreamContext.destination,
  });

  assert.ok(downstreamMixer.GetInput(
    downstreamRuntime.ResolveSfxRoute("100"),
    "sfx",
  ), "downstream-volume measurement remains signal-transparent");

  for (const bytes of [
    MeterParameters({ gameParameterId: 1312763804 }),
    (() =>
    {
      const value = new Uint8Array(29);

      value.set(MeterParameters());
      return value;
    })(),
  ])
  {
    const blockedContext = MixerContext();
    const blockedCatalog = MixerCatalog();

    AddGraphMeter(blockedCatalog, "500", "910", bytes);
    const blockedRuntime = new CjsBusGraphRuntime(blockedCatalog);
    const blockedMixer = new CjsSharedBusMixer({
      context: blockedContext,
      runtime: blockedRuntime,
      destination: blockedContext.destination,
    });

    assert.equal(
      blockedMixer.GetInput(blockedRuntime.ResolveSfxRoute("100"), "sfx"),
      null,
    );
    assert.equal(blockedContext.gains.length, 0);
    assert.equal(blockedContext.filters.length, 0);
  }
});

test("strict shared Bus mixer omits only provably silenced static Aux returns", () =>
{
  const context = MixerContext();
  const catalog = MixerCatalog();
  const controls = AddSilentAuxReturn(catalog);
  const send = StaticAuxSend("700");

  catalog.routes[0].userAuxSends = [ send ];
  catalog.buses["500"].userAuxSends = [ send ];
  catalog.buses["500"].requiresProcessing = [ "aux-sends" ];
  const runtime = new CjsBusGraphRuntime(catalog);
  const mixer = new CjsSharedBusMixer({
    context,
    runtime,
    destination: context.destination,
    ...controls,
    globalReaders: SharedControlReaders(),
  });
  const input = mixer.GetInput(runtime.ResolveSfxRoute("100"), "sfx");

  assert.ok(input);
  assert.equal(
    context.gains.length,
    4,
    "the omitted wet return allocates only the root's shared fader",
  );
  assert.equal(
    input.connectedTo.connectedTo.connectedTo.connectedTo,
    context.destination,
  );

  const mutations = [
    value => { value.routes[0].userAuxSends[0].dynamic = true; },
    value => { value.routes[0].userAuxSends[0].lowPass = 1; },
    value => { value.buses["800"].makeUpGainDb = 1; },
    value => { value.buses["800"].busVolumeMayIncrease = true; },
    value =>
    {
      value.buses["700"].effects[0].bypass = false;
      value.buses["700"].requiresProcessing.push("effects");
    },
    value =>
    {
      value.buses["700"].userAuxSends = [ StaticAuxSend("700") ];
      value.buses["700"].requiresProcessing.push("aux-sends");
    },
  ];

  for (const mutate of mutations)
  {
    const blockedCatalog = MixerCatalog();
    const blockedControls = AddSilentAuxReturn(blockedCatalog);

    blockedCatalog.routes[0].userAuxSends = [ StaticAuxSend("700") ];
    mutate(blockedCatalog);
    const blockedContext = MixerContext();
    const blockedRuntime = new CjsBusGraphRuntime(blockedCatalog);
    const blockedMixer = new CjsSharedBusMixer({
      context: blockedContext,
      runtime: blockedRuntime,
      destination: blockedContext.destination,
      ...blockedControls,
      globalReaders: SharedControlReaders(),
    });

    assert.equal(
      blockedMixer.GetInput(blockedRuntime.ResolveSfxRoute("100"), "sfx"),
      null,
    );
    assert.equal(blockedContext.gains.length, 0);
  }

  for (const [ catalogMutation, controlMutation ] of [
    [
      () => {},
      value => { value.busRtpcs.buses["1"][0].points[1].value = 0.1; },
    ],
    [
      () => {},
      value => { value.busStates.buses["1"][0].states[0].gainDb = 1; },
    ],
    [
      value => { value.buses["800"].busVolumeDb = -50; },
      value =>
      {
        const curve = value.busRtpcs.buses["1"][0];

        curve.property = "voice-volume";
        curve.points[1].value = -1;
      },
    ],
  ])
  {
    const realizedCatalog = MixerCatalog();
    const realizedControls = AddSilentAuxReturn(realizedCatalog);

    realizedCatalog.routes[0].userAuxSends = [ StaticAuxSend("700") ];
    catalogMutation(realizedCatalog);
    controlMutation(realizedControls);
    const realizedContext = MixerContext();
    const realizedRuntime = new CjsBusGraphRuntime(realizedCatalog);
    const realizedMixer = new CjsSharedBusMixer({
      context: realizedContext,
      runtime: realizedRuntime,
      destination: realizedContext.destination,
      ...realizedControls,
      globalReaders: SharedControlReaders(),
    });

    const realizedInput = realizedMixer.GetInput(
      realizedRuntime.ResolveSfxRoute("100"),
      "sfx",
    );

    assert.ok(
      realizedInput,
      "a return that is no longer provably silent uses the exact Aux path",
    );
    assert.equal(
      realizedInput.connections.length,
      2,
      "the no-longer-silent return allocates a dry/wet fan-out",
    );
  }
});

test("a State-driven shared Bus fader is not realized without global readers", () =>
{
  // Null readers are null as a whole: the mixer cannot evaluate the State
  // driving the fader, so the route stays on its legacy path rather than
  // reading a default.
  const catalog = MixerCatalog();

  catalog.buses["500"].requiresProcessing = [ "state" ];
  const busStates = {
    schemaVersion: 2,
    buses: {
      "500": [ {
        group: "mix_state",
        groupId: "10",
        syncType: 0,
        effectiveSyncType: 0,
        states: [ { stateId: "20", state: "on", gainDb: -6 } ],
      } ],
    },
  };
  const runtime = new CjsBusGraphRuntime(catalog);
  const unwiredContext = MixerContext();
  const unwired = new CjsSharedBusMixer({
    context: unwiredContext,
    runtime,
    destination: unwiredContext.destination,
    busStates,
    globalReaders: null,
  });

  assert.equal(unwired.GetInput(runtime.ResolveSfxRoute("100"), "sfx"), null);
  assert.equal(unwiredContext.gains.length, 0);

  const wiredContext = MixerContext();
  const wired = new CjsSharedBusMixer({
    context: wiredContext,
    runtime,
    destination: wiredContext.destination,
    busStates,
    globalReaders: GlobalReadersWith({
      getGlobalStatePropertyWeights: () => [ { state: "on", weight: 1 } ],
    }),
  });

  assert.ok(wired.GetInput(runtime.ResolveSfxRoute("100"), "sfx"));
});

test("shared Bus mixer realizes one exact static SFX Aux fan-out", () =>
{
  const context = MixerContext();
  const catalog = MixerCatalog();

  AddAudibleAuxReturn(catalog);
  catalog.buses["500"].requiresProcessing = [ "state" ];
  catalog.buses["1"].requiresProcessing = [ "state" ];
  const busStates = {
    schemaVersion: 2,
    buses: {
      "500": [ {
        group: "dry_filter",
        groupId: "10",
        syncType: 0,
        effectiveSyncType: 0,
        states: [ { stateId: "20", state: "on", lowPass: -70 } ],
      } ],
      "1": [ {
        group: "common_filter",
        groupId: "11",
        syncType: 0,
        effectiveSyncType: 0,
        states: [ {
          stateId: "21",
          state: "on",
          lowPass: 100,
          highPass: 20,
        } ],
      } ],
    },
  };
  const runtime = new CjsBusGraphRuntime(catalog);
  const mixer = new CjsSharedBusMixer({
    context,
    runtime,
    destination: context.destination,
    busStates,
    globalReaders: GlobalReadersWith({
      getGlobalStatePropertyWeights: () => [ { state: "on", weight: 1 } ],
      getGlobalStateTransitionBoundaries: () => [ 2 ],
    }),
  });
  const input = mixer.GetInput(runtime.ResolveSfxRoute("100"), "sfx");
  const dryFilter = input.connections[0];
  const sendGain = input.connections[1];
  const dryHighPass = dryFilter.connectedTo;
  const dryInput = dryHighPass.connectedTo;
  const commonInput = dryInput.connectedTo;
  const wetFilter = sendGain.connectedTo;
  const wetHighPass = wetFilter.connectedTo;
  const auxInput = wetHighPass.connectedTo;

  assert.equal(input.connections.length, 2, "the route entry fans out once");
  assert.ok(Math.abs(sendGain.gain.value - 10 ** (-14 / 20)) < 1e-12);
  assert.equal(auxInput.connectedTo, commonInput, "wet and dry merge once");
  assert.equal(dryFilter.type, "lowpass");
  assert.equal(dryHighPass.type, "highpass");
  assert.equal(wetFilter.type, "lowpass");
  assert.equal(wetHighPass.type, "highpass");
  assert.equal(commonInput.connectedTo, context.destination);
  assert.equal(
    dryFilter.frequency.value,
    wwiseFilterPercentToHz(30),
    "signed child and parent LPF values add before the final clamp",
  );
  assert.equal(wetFilter.frequency.value, wwiseFilterPercentToHz(100));
  assert.equal(context.filters.length, 4, "each route leg owns one LPF/HPF pair");
  assert.equal(dryFilter.frequency.curves.length, 1);
  assert.equal(wetFilter.frequency.curves.length, 1);
  assert.equal(
    mixer.GetInput(runtime.ResolveMusicRoute("200"), "music"),
    null,
    "audible route-level Aux remains SFX-only",
  );

  context.currentTime = 0.5;
  mixer.RefreshBusControls();
  assert.equal(dryFilter.frequency.sets.at(-1)[1], 0.5);
  assert.equal(wetFilter.frequency.sets.at(-1)[1], 0.5);

  const nodes = [ ...context.gains, ...context.filters ];

  mixer.Dispose();
  assert.ok(nodes.every(node => node.disconnected));
});

test("exact SFX Aux legs place Bus ducks after additive State filters", () =>
{
  const context = MixerContext();
  const catalog = MixerCatalog();

  context.currentTime = 1;
  AddAudibleAuxReturn(catalog);
  catalog.buses["500"].requiresProcessing = [ "state" ];
  catalog.buses["1"].requiresProcessing = [ "state" ];
  const busStates = {
    schemaVersion: 2,
    buses: {
      "500": [ {
        group: "dry_filter",
        groupId: "10",
        syncType: 0,
        effectiveSyncType: 0,
        states: [ { stateId: "20", state: "on", lowPass: -70 } ],
      } ],
      "1": [ {
        group: "common_filter",
        groupId: "11",
        syncType: 0,
        effectiveSyncType: 0,
        states: [ { stateId: "21", state: "on", lowPass: 100 } ],
      } ],
    },
  };
  const controller = new CjsBusDuckingController({
    schemaVersion: 1,
    sources: {
      "900": {
        recoveryMs: 0,
        maxDuckVolumeDb: -96,
        targets: [ {
          targetBusId: "500",
          volumeDb: -6,
          fadeOutMs: 0,
          fadeInMs: 0,
          curve: 4,
          targetProperty: "bus-volume",
        } ],
      },
      "901": {
        recoveryMs: 0,
        maxDuckVolumeDb: -96,
        targets: [ {
          targetBusId: "1",
          volumeDb: -9,
          fadeOutMs: 0,
          fadeInMs: 0,
          curve: 4,
          targetProperty: "voice-volume",
        } ],
      },
      "902": {
        recoveryMs: 0,
        maxDuckVolumeDb: -96,
        targets: [ {
          targetBusId: "1",
          volumeDb: -3,
          fadeOutMs: 0,
          fadeInMs: 0,
          curve: 4,
          targetProperty: "bus-volume",
        } ],
      },
    },
  });

  controller.ScheduleActivity([ "900", "901", "902" ], 0, 10);
  const runtime = new CjsBusGraphRuntime(catalog);
  const mixer = new CjsSharedBusMixer({
    context,
    runtime,
    destination: context.destination,
    busStates,
    busDuckingController: controller,
    globalReaders: GlobalReadersWith({
      getGlobalStatePropertyWeights: () => [ { state: "on", weight: 1 } ],
      getGlobalStateTransitionBoundaries: () => [],
    }),
  });
  const input = mixer.GetInput(runtime.ResolveSfxRoute("100"), "sfx");
  const dryFilter = input.connections[0];
  const sendGain = input.connections[1];
  const dryDuck = dryFilter.connectedTo;
  const wetFilter = sendGain.connectedTo;
  const wetDuck = wetFilter.connectedTo;

  assert.equal(dryFilter.type, "lowpass");
  assert.equal(wetFilter.type, "lowpass");
  assert.equal(
    dryFilter.frequency.value,
    wwiseFilterPercentToHz(30),
    "the dry leg adds every State filter offset before clamping",
  );
  assert.equal(wetFilter.frequency.value, wwiseFilterPercentToHz(100));
  assert.ok(Math.abs(dryDuck.gain.value - 10 ** (-9 / 20)) < 1e-12);
  assert.ok(Math.abs(wetDuck.gain.value - 10 ** (-3 / 20)) < 1e-12);
  assert.notEqual(
    dryDuck.gain.value,
    10 ** (-18 / 20),
    "Voice-target ducking remains at the pre-split voice stage",
  );
  assert.equal(dryDuck.connectedTo.connectedTo, wetDuck.connectedTo.connectedTo);

  context.currentTime = 11;
  controller.ScheduleActivity([ "900", "902" ], 11, 15);
  mixer.RefreshBusControls();
  assert.equal(dryDuck.gain.sets.at(-1)[1], 11);
  assert.equal(wetDuck.gain.sets.at(-1)[1], 11);
  assert.ok(dryDuck.gain.curves.length > 0);
  assert.ok(wetDuck.gain.curves.length > 0);

  mixer.Dispose();
  controller.Dispose();
});

test("exact SFX Aux rejects a source whose duck floor spans Voice and Bus stages", () =>
{
  const context = MixerContext();
  const catalog = MixerCatalog();

  AddAudibleAuxReturn(catalog);
  const controller = new CjsBusDuckingController({
    schemaVersion: 1,
    sources: {
      "900": {
        recoveryMs: 0,
        maxDuckVolumeDb: -10,
        targets: [
          {
            targetBusId: "500",
            volumeDb: -8,
            fadeOutMs: 0,
            fadeInMs: 0,
            curve: 4,
            targetProperty: "bus-volume",
          },
          {
            targetBusId: "1",
            volumeDb: -8,
            fadeOutMs: 0,
            fadeInMs: 0,
            curve: 4,
            targetProperty: "voice-volume",
          },
        ],
      },
    },
  });
  const runtime = new CjsBusGraphRuntime(catalog);
  const mixer = new CjsSharedBusMixer({
    context,
    runtime,
    destination: context.destination,
    busDuckingController: controller,
  });

  assert.equal(mixer.GetInput(runtime.ResolveSfxRoute("100"), "sfx"), null);
  assert.equal(context.gains.length, 0, "failed placement allocates no graph");
});

test("exact SFX Aux rejects one duck source split across opposite branches", () =>
{
  const context = MixerContext();
  const catalog = MixerCatalog();

  AddAudibleAuxReturn(catalog);
  const controller = new CjsBusDuckingController({
    schemaVersion: 1,
    sources: {
      "900": {
        recoveryMs: 0,
        maxDuckVolumeDb: -10,
        targets: [
          {
            targetBusId: "500",
            volumeDb: -8,
            fadeOutMs: 0,
            fadeInMs: 0,
            curve: 4,
            targetProperty: "voice-volume",
          },
          {
            targetBusId: "700",
            volumeDb: -8,
            fadeOutMs: 0,
            fadeInMs: 0,
            curve: 4,
            targetProperty: "bus-volume",
          },
        ],
      },
    },
  });
  const runtime = new CjsBusGraphRuntime(catalog);
  const mixer = new CjsSharedBusMixer({
    context,
    runtime,
    destination: context.destination,
    busDuckingController: controller,
  });

  assert.equal(mixer.GetInput(runtime.ResolveSfxRoute("100"), "sfx"), null);
  assert.equal(context.gains.length, 0, "the union placement fails atomically");
});

test("exact SFX Aux rejects wet-only duck sources and Voice targets", () =>
{
  for (const [ sourceBusId, targetBusId, targetProperty ] of [
    [ "700", "1", "bus-volume" ],
    [ "900", "700", "voice-volume" ],
  ])
  {
    const context = MixerContext();
    const catalog = MixerCatalog();

    AddAudibleAuxReturn(catalog);
    if (sourceBusId === "700")
    {
      catalog.buses["700"].requiresProcessing.push("ducking");
    }
    const controller = new CjsBusDuckingController({
      schemaVersion: 1,
      sources: {
        [sourceBusId]: {
          recoveryMs: 0,
          maxDuckVolumeDb: -96,
          targets: [ {
            targetBusId,
            volumeDb: -6,
            fadeOutMs: 0,
            fadeInMs: 0,
            curve: 4,
            targetProperty,
          } ],
        },
      },
    });
    const runtime = new CjsBusGraphRuntime(catalog);
    const mixer = new CjsSharedBusMixer({
      context,
      runtime,
      destination: context.destination,
      busDuckingController: controller,
    });

    assert.equal(mixer.GetInput(runtime.ResolveSfxRoute("100"), "sfx"), null);
    assert.equal(context.gains.length, 0, "wet-only ducking allocates no graph");
  }
});

test("audible route Aux qualification fails atomically at asymmetric controls", () =>
{
  const mutations = [
    value => { value.routes[0].userAuxSends[0].dynamic = true; },
    value => { value.routes[0].userAuxSends[0].lowPass = 1; },
    value =>
    {
      value.routes[0].reflectionsAuxSend = {
        targetBusId: "700",
        gainDb: -20,
        dynamic: false,
      };
    },
    value =>
    {
      value.routes[0].userAuxSends.push(
        StaticAuxSend("700", { slotIndex: 1, gainDb: -20 }),
      );
    },
    value => { value.routes[0].authoredBusMakeUpGainDb = 1; },
    value => { value.routes[0].authoredOutputBusVolumeDb = 1; },
    value => { value.buses["500"].makeUpGainDb = 1; },
    value => { value.buses["700"].outputBusVolumeDb = 1; },
    value => { value.buses["500"].busVolumeActionControlled = true; },
    value => { value.buses["700"].busVolumeMayIncrease = true; },
    value =>
    {
      AddGraphEffect(value, "700", "920", 0, ParametricEqParameters());
      value.buses["700"].requiresProcessing.push("auxiliary-bus");
    },
  ];

  for (const mutate of mutations)
  {
    const context = MixerContext();
    const catalog = MixerCatalog();

    AddAudibleAuxReturn(catalog);
    mutate(catalog);
    const runtime = new CjsBusGraphRuntime(catalog);
    const mixer = new CjsSharedBusMixer({
      context,
      runtime,
      destination: context.destination,
    });

    assert.equal(mixer.GetInput(runtime.ResolveSfxRoute("100"), "sfx"), null);
    assert.equal(context.gains.length, 0);
    assert.equal(context.filters.length, 0);
  }

  for (const busId of [ "500", "700" ])
  {
    const context = MixerContext();
    const catalog = MixerCatalog();

    AddAudibleAuxReturn(catalog);
    catalog.buses[busId].requiresProcessing.push("state");
    const runtime = new CjsBusGraphRuntime(catalog);
    const mixer = new CjsSharedBusMixer({
      context,
      runtime,
      destination: context.destination,
      busStates: {
        schemaVersion: 2,
        buses: {
          [busId]: [ {
            group: "pitch",
            groupId: "10",
            syncType: 0,
            effectiveSyncType: 0,
            states: [ { stateId: "20", state: "on", pitchCents: -100 } ],
          } ],
        },
      },
      globalReaders: SharedControlReaders({ state: "on" }),
    });

    assert.equal(mixer.GetInput(runtime.ResolveSfxRoute("100"), "sfx"), null);
    assert.equal(context.gains.length, 0, "branch-only pitch allocates nothing");
  }

  {
    const context = MixerContext();
    const catalog = MixerCatalog();

    AddAudibleAuxReturn(catalog);
    catalog.buses["800"] = MixerBus({
      parentBusId: "1",
      requiresProcessing: [ "state" ],
    });
    catalog.buses["700"].parentBusId = "800";
    const runtime = new CjsBusGraphRuntime(catalog);
    const mixer = new CjsSharedBusMixer({
      context,
      runtime,
      destination: context.destination,
      busStates: {
        schemaVersion: 2,
        buses: {
          "800": [ {
            group: "pitch",
            groupId: "10",
            syncType: 0,
            effectiveSyncType: 0,
            states: [ { stateId: "20", state: "on", pitchCents: -100 } ],
          } ],
        },
      },
      globalReaders: SharedControlReaders({ state: "on" }),
    });

    assert.equal(mixer.GetInput(runtime.ResolveSfxRoute("100"), "sfx"), null);
    assert.equal(
      context.gains.length,
      0,
      "pitch on an intermediate wet-only Bus allocates nothing",
    );
  }
});

test("strict shared Bus mixer allocates nothing across authored processing barriers", () =>
{
  const barriers = [
    catalog => { catalog.routes[0].userAuxSends = [ { targetBusId: "700" } ]; },
    catalog => { catalog.routes[0].outputBusId = "600"; },
    catalog => { catalog.buses["500"].parentBusId = "600"; },
    catalog => { catalog.buses["1"].parentBusId = "600"; },
    catalog => { catalog.buses["500"].type = "auxiliary-bus"; },
    catalog => { catalog.buses["500"].channelConfig.raw = 1; },
    catalog =>
    {
      catalog.buses["500"].positioning.flags = 2;
      catalog.buses["500"].positioning.listenerRelative = true;
    },
    catalog =>
    {
      catalog.buses["500"].hdr.flags = 1;
      catalog.buses["500"].hdr.enabled = true;
    },
    catalog => { catalog.buses["500"].requiresProcessing = [ "unsupported-rtpc" ]; },
    catalog =>
    {
      catalog.buses["500"].effects = [ { effectId: "900", bypass: false } ];
      catalog.buses["500"].requiresProcessing = [ "effects" ];
    },
    catalog =>
    {
      catalog.buses["500"].userAuxSends = [ { targetBusId: "700" } ];
      catalog.buses["500"].requiresProcessing = [ "aux-sends" ];
    },
  ];

  for (const mutate of barriers)
  {
    const context = MixerContext();
    const catalog = MixerCatalog();

    mutate(catalog);
    const runtime = new CjsBusGraphRuntime(catalog);
    const mixer = new CjsSharedBusMixer({
      context,
      runtime,
      destination: context.destination,
    });

    assert.equal(mixer.GetInput(runtime.ResolveSfxRoute("100"), "sfx"), null);
    assert.equal(context.gains.length, 0, "a blocked route cannot allocate a partial graph");
  }

  const context = MixerContext();
  const bypassed = MixerCatalog();

  bypassed.buses["500"].effects = [ { effectId: "900", bypass: true } ];
  const runtime = new CjsBusGraphRuntime(bypassed);
  const mixer = new CjsSharedBusMixer({
    context,
    runtime,
    destination: context.destination,
  });

  assert.ok(mixer.GetInput(runtime.ResolveSfxRoute("100"), "sfx"));
});

test("CjsAudioSystem validates optional Web Audio realization policies", () =>
{
  assert.throws(
    () => new CjsAudioSystem({ wwiseDistortion: "approximate" }),
    /Unsupported Wwise distortion realization mode/u,
  );
  assert.throws(
    () => new CjsAudioSystem({ wwiseReverb: "approximate" }),
    /Unsupported Wwise reverb realization mode/u,
  );
  assert.throws(
    () => new CjsAudioSystem({ wwiseRoomVerb: "approximate" }),
    /Unsupported Wwise RoomVerb realization mode/u,
  );
  assert.throws(
    () => new CjsAudioSystem({
      wwiseObstructionOcclusion: "approximate",
    }),
    /Unsupported Wwise obstruction\/occlusion realization mode/u,
  );
  assert.doesNotThrow(() => new CjsAudioSystem({
    wwiseDistortion: "approximate-web-audio",
    wwiseReverb: "approximate-web-audio",
    wwiseRoomVerb: "approximate-web-audio",
    wwiseObstructionOcclusion: "approximate-web-audio",
  }));
});

test("CjsAudioSystem owns one Bus graph runtime for a library generation", () =>
{
  let captured = null;
  let capturedMixer = null;
  let disposed = false;
  const catalog = MixerCatalog();
  const busStates = {
    schemaVersion: 2,
    buses: {
      "500": [ {
        group: "mode",
        groupId: "10",
        syncType: 0,
        effectiveSyncType: 0,
        states: [ { stateId: "20", state: "on", gainDb: -6 } ],
      } ],
    },
  };

  catalog.buses["500"].requiresProcessing = [ "state" ];
  const system = new CjsAudioSystem({
    createContext: () => FakeContext([]),
    audioMetadata: { Events: {}, SoundBanks: {}, WemFileIDs: {} },
    busGraph: catalog,
    busStates,
    createMusicEngine(options)
    {
      captured = options.busGraphRuntime;
      capturedMixer = options.busMixer;
      return MusicEngineWith({
        HandlesEvent: () => false,
        PostEvent: () => false,
        ExecuteAction() {},
        Process() {},
        Dispose() { disposed = true; },
      });
    },
  });

  system.Attach();
  assert.equal(system.Enable(), true);
  assert.ok(captured);
  assert.ok(capturedMixer);
  assert.equal(captured.ResolveSfxRoute("100").index, 0);
  const mixerInput = capturedMixer.GetInput(
    captured.ResolveSfxRoute("100"),
    "sfx",
  );

  assert.ok(mixerInput);
  system.Dispose();
  assert.equal(disposed, true);
  assert.equal(mixerInput.disconnected, true);
  assert.equal(capturedMixer.GetInput(captured.ResolveSfxRoute("100"), "sfx"), null);
  assert.equal(captured.ResolveSfxRoute("100"), null);
});

test("CjsAudioSystem forwards explicit Meter and voice-limit policies", () =>
{
  let runtime = null;
  let mixer = null;
  const catalog = MixerCatalog();

  AddGraphMeter(
    catalog,
    "500",
    "910",
    MeterParameters({ gameParameterId: 1312763804 }),
  );
  catalog.buses["500"].requiresProcessing.push("voice-limits");
  const system = new CjsAudioSystem({
    createContext: () => FakeContext([]),
    audioMetadata: { Events: {}, SoundBanks: {}, WemFileIDs: {} },
    busGraph: catalog,
    wwiseMeterFeedback: "omit-telemetry",
    wwiseVoiceLimits: "ignore",
    createMusicEngine(options)
    {
      runtime = options.busGraphRuntime;
      mixer = options.busMixer;
      return MusicEngineWith({
        HandlesEvent: () => false,
        PostEvent: () => false,
        ExecuteAction() {},
        Process() {},
        Dispose() {},
      });
    },
  });

  system.Attach();
  assert.equal(system.Enable(), true);
  assert.ok(mixer.GetInput(runtime.ResolveSfxRoute("100"), "sfx"));
  system.Dispose();
});

test("CjsAudioSystem realizes an emitter event end to end on a fake AudioContext", async () =>
{
  const log = [];
  const system = new CjsAudioSystem({
    createContext: () => FakeContext(log),
    loadBuffer: async () => ({ fake: "buffer" }),
    audioMetadata: {
      Events: {
        engine_loop: { eventID: 11, maxRadiusAttenuation: 500, isLoop: 1, is2D: 0, isVital: 0, eventsStoppedBy: [], soundbanks: ["ships.bnk"] },
        hit_once: { eventID: 12, maxRadiusAttenuation: 500, isLoop: 0, is2D: 0, isVital: 0, eventsStoppedBy: [], soundbanks: ["ships.bnk"] }
      },
      SoundBanks: { "ships.bnk": { EssentialSoundBank: 0 } },
      WemFileIDs: {}
    }
  });
  system.Attach();
  try
  {
    assert.equal(system.Enable(["ships.bnk"]), true);
    // Catalog-route backend completes bank loads immediately.
    assert.equal(system.manager.GetSoundBankStatus("ships.bnk"), AudManager.SoundBankStatus.LOADED);

    const emitter = new AudEmitter();
    emitter.SetPosition([1, 0, 0], [0, 1, 0], [10, 0, 0]);
    emitter.Wake();

    const playingID = emitter.SendEvent("engine_loop");
    assert.ok(playingID > 0, "live post returns a real playing id");
    assert.equal(system.backend.GetPlayingCount(), 1);

    // Media resolves async; the source then starts with the loop flag.
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(log.includes("start"), "buffer source started");
    const source = log.find(item => typeof item === "object" && "loop" in item);
    assert.equal(source.loop, true, "repository loop flag reached the source");

    // Position reached the panner.
    const panner = log.find(item => typeof item === "object" && item.positionX);
    assert.equal(panner.positionX.value, 10);
    assert.equal(panner.panningModel, "HRTF");
    assert.deepEqual(
      [panner.orientationX.value, panner.orientationY.value, panner.orientationZ.value],
      [1, 0, 0],
      "effective emitter front reached the panner");

    // Carbon's authored volume control group: the master level RTPC drives
    // the master gain audibly (0..1 user setting).
    system.manager.SetGlobalRTPC("menu_main_master_level", 0.5);
    assert.equal(system.backend.masterGain.gain.value, 0.5, "master volume RTPC maps to the master bus");
    system.backend.SetSfxVolume(0.25);
    assert.equal(system.backend.sfxGain.gain.value, 0.25, "sfx bus volume is independent");

    // Stop fades, halts, and the end-of-event callback clears bookkeeping.
    emitter.StopSound(playingID);
    assert.ok(log.includes("fade"));
    assert.equal(system.backend.GetPlayingCount(), 0, "EventFinishedCallback fired");
    assert.equal(emitter.GetPlayingEvents().size, 0);
  }
  finally
  {
    system.Dispose();
  }
});

test("pre-attachment authored eventName is recovered exactly once", async () =>
{
  const log = [];
  const system = new CjsAudioSystem({
    createContext: () => FakeContext(log),
    loadBuffer: async () => ({ fake: "buffer" }),
    audioMetadata: {
      Events: {
        engine_loop: {
          eventID: 11,
          maxRadiusAttenuation: 500,
          isLoop: 1,
          is2D: 0,
          isVital: 0,
          eventsStoppedBy: [],
          soundbanks: [ "ships.bnk" ],
        },
      },
      SoundBanks: { "ships.bnk": { EssentialSoundBank: 0 } },
      WemFileIDs: {},
    },
  });
  const emitter = AudEmitter.from({ eventName: "engine_loop" });
  // Placement is SetPosition's job; position is READ in Carbon.
  emitter.SetPosition([ 0, 0, 1 ], [ 0, 1, 0 ], [ 10, 0, 0 ]);

  system.AdoptEmitter(emitter);
  system.Attach();
  try
  {
    assert.equal(system.Enable([ "ships.bnk" ]), true);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(system.backend.GetPlayingCount(), 1);
    assert.equal(log.filter(value => value === "start").length, 1);

    system.AdoptEmitter(emitter);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(system.backend.GetPlayingCount(), 1);
    assert.equal(log.filter(value => value === "start").length, 1);

    system.Disable();
    assert.equal(system.Enable([ "ships.bnk" ]), true);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(system.backend.GetPlayingCount(), 1);
    assert.equal(
      log.filter(value => value === "start").length,
      2,
      "re-enable performs only Carbon's normal loop wake replay",
    );
  }
  finally
  {
    system.Dispose();
  }
});

test("pre-backend listener placement realizes its actual stored orientation once", () =>
{
  let writes = 0;
  const CountingParam = () =>
  {
    let current = 0;
    return {
      get value()
      {
        return current;
      },
      set value(value)
      {
        current = value;
        writes++;
      },
      // A live change is smoothed.
      setTargetAtTime()
      {
        writes++;
      },
    };
  };
  const context = FakeContext([]);
  for (const name of [
    "positionX", "positionY", "positionZ",
    "forwardX", "forwardY", "forwardZ",
    "upX", "upY", "upZ",
  ])
  {
    context.listener[name] = CountingParam();
  }
  const system = new CjsAudioSystem({
    createContext: () => context,
    audioMetadata: {
      Events: {},
      SoundBanks: {},
      WemFileIDs: {},
    },
  });
  const listener = new AudListener();

  listener.SetPosition([ 1, 0, 0 ], [ 0, 1, 0 ], [ 3, 4, 5 ]);
  listener._hasReceivedPosition = true;
  system.AdoptEmitter(listener);
  system.Attach();
  try
  {
    assert.equal(system.Enable(), true);
    assert.deepEqual([
      context.listener.positionX.value,
      context.listener.positionY.value,
      context.listener.positionZ.value,
      context.listener.forwardX.value,
      context.listener.forwardY.value,
      context.listener.forwardZ.value,
      context.listener.upX.value,
      context.listener.upY.value,
      context.listener.upZ.value,
    ], [ 3, 4, 5, 1, 0, 0, 0, 1, 0 ]);
    assert.equal(writes, 9);

    system.AdoptEmitter(listener);
    system.Disable();
    assert.equal(system.Enable(), true);
    assert.equal(writes, 9, "the same backend does not receive duplicate placement writes");

    listener.SetPosition([ 0, 0, 1 ], [ 0, 1, 0 ], [ 6, 7, 8 ]);
    assert.equal(writes, 18, "live listener changes still apply");
  }
  finally
  {
    system.Dispose();
  }
});

test("listener realization retries when a backend arrives after placement", () =>
{
  const writes = [];
  const backend = { SetListenerPosition: (...values) => writes.push(values) };

  AudGameObjResource.backend = null;
  try
  {
    const listener = new AudListener();

    listener.SetPosition([ 1, 0, 0 ], [ 0, 0, 1 ], [ 2, 3, 4 ]);
    assert.equal(listener.RealizePlacement(), false);

    AudGameObjResource.backend = backend;
    assert.equal(listener.RealizePlacement(), true);
    assert.equal(listener.RealizePlacement(), false);
    assert.equal(writes.length, 1);
  }
  finally
  {
    AudGameObjResource.backend = null;
  }
});


test("temporary culling preserves authored per-object SFX container state", () =>
{
  const log = [];
  const sfx = new CjsSfxEngine({
    graph: {
      schemaVersion: 2,
      events: {
        step: [ { nodeId: "1" } ],
      },
      nodes: {
        "1": {
          type: "sequence",
          scope: "object",
          children: [
            { nodeId: "2" },
            { nodeId: "3" },
          ],
        },
        "2": { type: "sound", mediaId: "10" },
        "3": { type: "sound", mediaId: "11" },
      },
    },
  });
  const system = new CjsAudioSystem({
    createContext: () => FakeContext(log),
    releaseGameObj: gameObjID => sfx.ReleaseGameObj(gameObjID),
    audioMetadata: {
      Events: {},
      SoundBanks: {},
      WemFileIDs: {},
    },
  });

  system.Attach();
  try
  {
    assert.equal(system.Enable(), true);
    const emitter = new AudEmitter();

    emitter.SetPosition([ 1, 0, 0 ], [ 0, 1, 0 ], [ 0, 0, 0 ]);
    system.AdoptEmitter(emitter);

    assert.equal(
      sfx.ResolveEvent("step", SfxControlsWith({ gameObjID: emitter.ID }))[0].mediaID,
      "10",
    );
    emitter.Cull();
    emitter.Wake();
    assert.equal(
      sfx.ResolveEvent("step", SfxControlsWith({ gameObjID: emitter.ID }))[0].mediaID,
      "11",
      "Cull/Wake preserves selection state across temporary node retirement",
    );

    const wrongInstance = new AudEmitter();

    wrongInstance.ID = emitter.ID;
    assert.equal(system.ReleaseEmitter(wrongInstance), false);
    assert.equal(
      system.manager.GetAudioEmitter(emitter.ID),
      emitter,
      "a different object reusing an ID cannot destructively release the owner",
    );

    assert.equal(system.ReleaseEmitter(emitter), true);
    assert.equal(system.ReleaseEmitter(emitter), false);
    assert.equal(
      sfx.ResolveEvent("step", SfxControlsWith({ gameObjID: emitter.ID }))[0].mediaID,
      "10",
      "permanent graph release clears object-scoped selection state",
    );
  }
  finally
  {
    system.Dispose();
  }
});

test("Cull composes loop retirement and one-shot range actions through the backend", async () =>
{
  const log = [];
  const context = FakeContext(log);
  const sources = [];

  context.createBufferSource = () =>
  {
    const source = {
      buffer: null,
      loop: false,
      onended: null,
      stoppedAt: null,
      connect() {},
      disconnect() {},
      start(time)
      {
        source.startedAt = time;
      },
      stop(time)
      {
        source.stoppedAt = time ?? context.currentTime;
      },
    };

    sources.push(source);
    return source;
  };

  const system = new CjsAudioSystem({
    createContext: () => context,
    loadBuffer: async () => ({ duration: 2 }),
    audioMetadata: {
      Events: {
        engine_loop: {
          eventID: 11,
          maxRadiusAttenuation: 100,
          isLoop: 1,
          is2D: 0,
          isVital: 0,
          eventsStoppedBy: [],
          soundbanks: [ "ships.bnk" ],
        },
        impact: {
          eventID: 12,
          maxRadiusAttenuation: 100,
          isLoop: 0,
          is2D: 0,
          isVital: 0,
          eventsStoppedBy: [],
          soundbanks: [ "ships.bnk" ],
        },
      },
      SoundBanks: {
        "ships.bnk": { EssentialSoundBank: 0 },
      },
      WemFileIDs: {},
    },
  });

  system.Attach();
  try
  {
    assert.equal(system.Enable([ "ships.bnk" ]), true);
    const emitter = new AudEmitter();

    emitter.SetPosition([ 1, 0, 0 ], [ 0, 1, 0 ], [ 0, 0, 0 ]);
    emitter.SetDistanceSqFromListener(0);
    system.AdoptEmitter(emitter);
    emitter.CalculateCullingWeight();

    const firstLoop = emitter.SendEvent("engine_loop");

    await new Promise(resolve => setImmediate(resolve));
    context.currentTime = 1;
    emitter.Cull();
    assert.equal(sources[0].stoppedAt, 4);
    assert.equal(emitter.GetPlayingEvents().has(firstLoop), true);

    emitter.Wake();
    await new Promise(resolve => setImmediate(resolve));
    const secondLoop = [ ...emitter.GetPlayingEvents().keys() ]
      .find(value => value !== firstLoop);

    assert.ok(secondLoop > firstLoop);
    assert.equal(
      log.filter(value => (value ?? {}).positionX).length,
      2,
      "Wake realizes a fresh emitter node generation",
    );

    if (sources[0].onended) sources[0].onended();
    assert.equal(emitter.GetPlayingEvents().has(firstLoop), false);
    assert.equal(
      emitter.GetPlayingEvents().has(secondLoop),
      true,
      "old-generation completion cannot remove the replayed loop",
    );

    emitter.StopSound(secondLoop, 0);
    if (sources[1].onended) sources[1].onended();

    emitter.SetDistanceSqFromListener(0);
    emitter.CalculateCullingWeight();
    const inRange = emitter.SendEvent("impact");

    await new Promise(resolve => setImmediate(resolve));
    context.currentTime = 2;
    emitter.Cull();
    assert.equal(
      sources[2].stoppedAt,
      null,
      "Break lets an in-range one-shot finish naturally",
    );
    if (sources[2].onended) sources[2].onended();
    assert.equal(emitter.GetPlayingEvents().has(inRange), false);

    emitter.Wake();
    emitter.SetDistanceSqFromListener(200 * 200);
    const outOfRange = emitter.SendEvent("impact");

    await new Promise(resolve => setImmediate(resolve));
    emitter.CalculateCullingWeight();
    context.currentTime = 3;
    emitter.Cull();
    assert.equal(
      sources[3].stoppedAt,
      4,
      "an out-of-range one-shot receives Carbon's default one-second stop",
    );
    if (sources[3].onended) sources[3].onended();
    assert.equal(emitter.GetPlayingEvents().has(outOfRange), false);
  }
  finally
  {
    system.Dispose();
  }
});

test("graph adoption owns AudioCurveSetDriver monitored watchers", () =>
{
  const system = new CjsAudioSystem({
    createContext: () => FakeContext([]),
    loadBuffer: async () => ({ fake: "buffer" }),
    audioMetadata: {
      Events: {},
      SoundBanks: {},
      WemFileIDs: {},
    },
  });
  const first = new AudioCurveSetDriver();
  first.audioParameterName = "boost";
  first.Initialize();
  const second = new AudioCurveSetDriver();
  second.audioParameterName = "boost";
  second.Initialize();
  class WatcherGraph extends ICjsGraphRoot { drivers = [first, second]; }
  meta.decorateField(WatcherGraph, "drivers", type.list(AudioCurveSetDriver));
  meta.define(WatcherGraph, { name: "AudioSystemWatcherGraph" });
  const graph = new WatcherGraph();

  system.Attach();
  try
  {
    assert.deepEqual(system.AdoptGraph(graph), [ first, second ]);
    assert.deepEqual(system.AdoptGraph(graph), [ first, second ]);
    assert.equal(system.manager.GetParameterInfo("boost"), null);

    assert.equal(system.Enable(), true);
    assert.equal(system.manager.GetParameterInfo("boost").watchers, 2);

    assert.deepEqual(system.ReleaseGraph(first), [ first ]);
    assert.equal(system.manager.GetParameterInfo("boost").watchers, 1);
    assert.deepEqual(system.ReleaseGraph(first), []);

    system.Dispose();
    assert.equal(system.manager.GetParameterInfo("boost"), null);
  }
  finally
  {
    system.Dispose();
  }
});

test("Dispose ends the manager and a fresh system can initialize the bank", () =>
{
  const log = [];
  let contexts = 0;
  const system = new CjsAudioSystem({
    createContext: () =>
    {
      contexts++;
      return FakeContext(log);
    },
    audioMetadata: {
      Events: {},
      SoundBanks: {
        "ships.bnk": { EssentialSoundBank: 0 },
      },
      WemFileIDs: {},
    },
  });

  system.Attach();
  assert.equal(system.Enable([ "ships.bnk" ]), true);
  assert.equal(system.manager.GetSoundBankStatus("ships.bnk"), AudManager.SoundBankStatus.LOADED);
  system.Dispose();

  assert.equal(system.manager.GetState(), "uninitialized");
  assert.equal(blue.desMan.FinalDelete(system.manager), false, "Dispose has ended the manager");
  assert.deepEqual(system.manager.GetLoadedSoundBanks(), []);

  const replacement = new CjsAudioSystem({
    createContext: () => { contexts++; return FakeContext(log); },
    audioMetadata: { Events: {}, SoundBanks: { "ships.bnk": { EssentialSoundBank: 0 } }, WemFileIDs: {} }
  });
  replacement.Attach();
  try
  {
    assert.equal(replacement.Enable([ "ships.bnk" ]), true);
    assert.equal(replacement.manager.GetSoundBankStatus("ships.bnk"), AudManager.SoundBankStatus.LOADED);
    assert.equal(contexts, 2, "a fresh system creates and initializes its own backend");
  }
  finally
  {
    replacement.Dispose();
  }
});


test("audioMetadataFromSoundbanksInfo builds the base repository shape", async () =>
{
  const { audioMetadataFromSoundbanksInfo, AudStaticDataRepository } = await import("../../../npm/dist/audio/index.js");
  const metadata = audioMetadataFromSoundbanksInfo({
    SoundBanksInfo: {
      SoundBanks: [
        {
          Id: "1", ShortName: "ships", Path: "SoundBanks\\ships.bnk",
          Events: [{ Id: "12345", Name: "engine_loop" }],
          Media: [{ Id: "777", ShortName: "engine.wem" }]
        },
        {
          Id: "2", ShortName: "weapons", Path: "SoundBanks\\weapons.bnk",
          Events: [{ Id: "12345", Name: "engine_loop" }, { Id: "22", Name: "fire" }]
        }
      ]
    }
  });
  // Live-posting must-haves are present without optional enrichment.
  assert.deepEqual(metadata.Events.engine_loop.soundbanks, ["ships.bnk", "weapons.bnk"]);
  assert.equal(metadata.Events.engine_loop.eventID, 12345);
  assert.equal(metadata.Events.engine_loop.isLoop, 0, "degraded default without enrichment");
  assert.equal(metadata.WemFileIDs["777"].SoundBank, "ships.bnk");

  const legacy = audioMetadataFromSoundbanksInfo({
    SoundBanksInfo: {
      SchemaVersion: "12",
      SoundbankVersion: "140",
      SoundBanks: [
        {
          Id: "3",
          ShortName: "common",
          Path: "Common.bnk",
          IncludedEvents: [
            {
              Id: "1483003980",
              Name: "Play_TestLoop",
              MaxAttenuation: "100."
            }
          ],
          IncludedMemoryFiles: [
            {
              Id: "839160035",
              ShortName: "loop.wav"
            }
          ]
        }
      ]
    }
  });
  assert.equal(legacy.Events.Play_TestLoop.eventID, 1483003980);
  assert.equal(legacy.Events.Play_TestLoop.maxRadiusAttenuation, 100);
  assert.equal(legacy.WemFileIDs["839160035"].SoundBank, "Common.bnk");

  // Optional enrichment supplies additional culling flags.
  const enriched = audioMetadataFromSoundbanksInfo(
    { SoundBanksInfo: { SoundBanks: [{ Id: "1", Path: "SoundBanks\\ships.bnk", Events: [{ Id: "12345", Name: "engine_loop" }] }] } },
    { Events: { engine_loop: { maxRadiusAttenuation: 250, isLoop: 1 } }, SoundBanks: { "init.bnk": { EssentialSoundBank: 1 } } }
  );
  assert.equal(enriched.Events.engine_loop.isLoop, 1);
  assert.equal(enriched.Events.engine_loop.maxRadiusAttenuation, 250);
  assert.deepEqual(enriched.Events.engine_loop.soundbanks, ["ships.bnk"], "SoundbanksInfo membership preserved");

  // The repository accepts the mapped shape directly.
  const repository = new AudStaticDataRepository();
  repository.Initialize(enriched);
  assert.equal(repository.EventIsLoop("engine_loop"), true);
  assert.equal(repository.GetEventRadiusSq("engine_loop"), 62500);
  assert.equal(repository.SoundBankIsEssential("init.bnk"), true);
  assert.deepEqual(repository.SoundBanksRequiredForEvent("engine_loop"), ["ships.bnk"]);
});


// Contract rewritten 2026-07-19: headless Enable used to report true while
// banks stuck in "loading" forever. Carbon's Enable bails un-enabled when
// Init fails (AudManager.cpp:848-881) and a disabled LoadBank tracks nothing
// (AudManager.cpp:538-575); no backend is that failure, so the manager stays
// a true null manager and known events queue emitter-side for a later wake.
test("CjsAudioSystem without a context is a true null manager; a later backend attachment replays the queued loop", async () =>
{
  const log = [];
  let contextAvailable = false;
  const system = new CjsAudioSystem({
    createContext: () => contextAvailable ? FakeContext(log) : null,
    loadBuffer: async () => ({ fake: "buffer" }),
    audioMetadata: {
      Events: {
        engine_loop: { eventID: 11, maxRadiusAttenuation: 500, isLoop: 1, is2D: 0, isVital: 0, eventsStoppedBy: [], soundbanks: ["ships.bnk"] }
      },
      SoundBanks: { "ships.bnk": { EssentialSoundBank: 0 } },
      WemFileIDs: {}
    }
  });
  system.Attach();
  try
  {
    assert.equal(system.Enable(["ships.bnk"]), false, "Carbon Init-failure semantics: no backend, no enable");
    assert.equal(system.backend, null);
    assert.equal(system.manager.GetState(), "uninitialized");
    assert.equal(system.manager.GetSoundBankStatus("ships.bnk"), AudManager.SoundBankStatus.NOT_LOADED, "disabled bank loads track nothing - nothing can stick in loading");
    assert.deepEqual(system.manager.GetLoadedSoundBanks(), []);

    const emitter = new AudEmitter();
    emitter.SetPosition([1, 0, 0], [0, 1, 0], [10, 0, 0]);
    assert.equal(emitter.SendEvent("engine_loop"), 0, "known loop returns the invalid playing id headless");
    assert.equal(emitter.SendEvent("unknown_event"), 0, "unknown event is still a 0 no-op");

    // The context becomes available (user gesture): the same Enable call now
    // initializes, loads the banks, and the wake pass replays the queued loop.
    contextAvailable = true;
    assert.equal(system.Enable(["ships.bnk"]), true, "backend attachment enables the engine");
    assert.equal(system.manager.GetSoundBankStatus("ships.bnk"), AudManager.SoundBankStatus.LOADED);
    assert.equal(system.backend.GetPlayingCount(), 1, "wake pass replayed the queued loop event");
    assert.equal(emitter.GetPlayingEvents().size, 1);

    await new Promise(resolve => setImmediate(resolve));
    assert.ok(log.includes("start"), "replayed loop reached a real buffer source");
  }
  finally
  {
    system.Dispose();
  }
});

test("an emitter that ends stops its looping sound and is unregistered; another emitter's loop plays on", async t =>
{
  const log = [];
  const system = new CjsAudioSystem({
    createContext: () => FakeContext(log),
    loadBuffer: async () => ({ fake: "buffer" }),
    audioMetadata: {
      Events: {
        engine_loop: { eventID: 11, maxRadiusAttenuation: 500, isLoop: 1, is2D: 0, isVital: 0, eventsStoppedBy: [], soundbanks: ["ships.bnk"] }
      },
      SoundBanks: { "ships.bnk": { EssentialSoundBank: 0 } },
      WemFileIDs: {}
    }
  });
  system.Attach();
  try
  {
    assert.equal(system.Enable(["ships.bnk"]), true);
    const ended = new AudEmitter(), kept = new AudEmitter();
    for (const emitter of [ ended, kept ])
    {
      emitter.SetPosition([1, 0, 0], [0, 1, 0], [10, 0, 0]);
      emitter.Wake();
      assert.notEqual(emitter.SendEvent("engine_loop"), 0);
    }
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(log.filter(entry => entry === "start").length, 2);
    assert.equal(system.backend.GetPlayingCount(), 2);

    const finished = t.mock.method(ended, "EventFinishedCallback");
    ended.Destruct();

    assert.equal(log.filter(entry => entry === "stop").length, 1, "its source stopped");
    assert.equal(system.backend.GetPlayingCount(), 1);
    assert.equal(finished.mock.callCount(), 0, "its callbacks are cancelled (AudGameObjResource.cpp:116-117)");
    assert.equal(system.manager.GetAudioEmitter(ended.ID), null);
    assert.equal(system.manager.soundPrioritization.GetPrioritizedAudioObjects().includes(ended), false);
    assert.equal(system.backend._emitterNodes.has(ended.ID), false, "the engine no longer has the game object");

    assert.equal(system.manager.GetAudioEmitter(kept.ID), kept);
    assert.equal(kept.GetPlayingEvents().size, 1);
    assert.equal(system.backend._emitterNodes.has(kept.ID), true);
  }
  finally
  {
    system.Dispose();
  }
});

for (const way of [ "Destruct", "ReleaseEmitter" ])
{
  test(`adopted emitters that leave through ${way} are kept by neither the system nor the SFX engine`, () =>
  {
    const container = (type, continuous) => ({ type, scope: "object", avoidRepeat: 1, children: [ { nodeId: "8" }, { nodeId: "9" } ], continuous });
    const loop = { loopCount: 0, transition: "disabled", resetPlaylistEachPlay: false };
    const sfx = new CjsSfxEngine({
      graph: {
        schemaVersion: 2,
        events: { random: [ { nodeId: "1" } ], step: [ { nodeId: "2" } ], ambience: [ { nodeId: "3" } ] },
        nodes: {
          "1": { ...container("random"), mode: "shuffle" },
          "2": container("sequence"),
          "3": container("sequence", loop),
          "8": { type: "sound", mediaId: "10" },
          "9": { type: "sound", mediaId: "11" }
        }
      }
    });
    const kept = () => [ sfx._randomHistory, sfx._shufflePools, sfx._sequencePositions, sfx._continuousSequencePositions, sfx._gameObjGenerations ]
      .reduce((count, map) => count + map.size, 0);
    const system = new CjsAudioSystem({ releaseGameObj: gameObjID => sfx.ReleaseGameObj(gameObjID) });
    system.Attach();
    try
    {
      const emitters = Array.from({ length: 200 }, () => system.AdoptEmitter(new AudEmitter()));
      const tokens = [];
      for (const { ID: gameObjID } of emitters)
      {
        for (const event of [ "random", "step", "ambience" ])
        {
          const program = sfx.ResolveProgram(event, SfxControlsWith({ gameObjID }));
          for (const play of program) tokens.push(...(play.continuations ?? []));
        }
      }
      assert.equal(system._adoptedEmitters.size, 200);
      assert.equal(tokens.length, 200);
      assert.ok(kept() >= 600, `${kept()} entries before`);

      const [ last ] = emitters.splice(-1);
      for (const emitter of emitters) way === "Destruct" ? emitter.Destruct() : assert.equal(system.ReleaseEmitter(emitter), true);

      assert.deepEqual([ ...system._adoptedEmitters.values() ], [ last ]);
      assert.throws(() => sfx.ContinueProgram(tokens[0].token, SfxControlsWith({ gameObjID: emitters[0].ID })), /invalidated/u);
      assert.ok(sfx.ContinueProgram(tokens.at(-1).token, SfxControlsWith({ gameObjID: last.ID })).length > 0, "the one left plays on");

      way === "Destruct" ? last.Destruct() : system.ReleaseEmitter(last);
      assert.equal(system._adoptedEmitters.size, 0);
      assert.equal(kept(), 0);
    }
    finally
    {
      system.Dispose();
    }
  });
}

test("an emitter ends without an audio manager", () =>
{
  assert.equal(AudGameObjResource.manager, null);
  const emitter = new AudEmitter();
  emitter.Destruct();
  assert.equal(emitter.IsDestructed(), true);
});
