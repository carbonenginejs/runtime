import test from "node:test";
import assert from "node:assert/strict";
import { CjsAudMan } from "../../../npm/dist/audio/CjsAudMan.js";
import { CjsSfxEngine } from "../../../npm/dist/audio/CjsSfxEngine.js";

function Harness(selections, is2D = false)
{
    const man = new CjsAudMan();
    const engine = new CjsSfxEngine({ graph: { events: {}, nodes: {}, programs: { play: [] } } });
    const calls = [];
    const buffers = new Map(selections.map(selection => [ selection.mediaID, { id: selection.mediaID } ]));
    const parent = new AbortController();
    const signals = new Map();
    const controls = {
        signal: parent.signal,
        getSfxProgramSignal(...args)
        {
            calls.push([ "signal", ...args ]);
            return signals.get(args[0]);
        },
        installSfxProgram(program)
        {
            calls.push([ "install", program ]);
            return program;
        },
        getVoiceVolumeDb: () => 0,
        getVoicePitchCents: () => 0,
    };
    man._library = { metadata: { Events: { play: { is2D } } } };
    man._sfxEngine = engine;
    man.LoadMedia = async (id, options) =>
    {
        calls.push([ "load", id, options.signal ]);
        return buffers.get(id);
    };
    const program = [ { kind: "stop" }, { kind: "play", selections } ];
    return { man, engine, controls, parent, signals, buffers, calls, program,
        run: () => man._LoadEventBuffer(1, "play", controls, program) };
}

function Selection(id, extra = {})
{
    return { mediaID: id, actionIndex: 2, leafIndex: id, loop: false, playbackRate: 1, ...extra };
}

test("SFX descriptors preserve minimal keys, omission, loaded identity and event spatial default", async () =>
{
    const selection = Object.freeze(Selection(1));
    const h = Harness([ selection ], true);
    const result = await h.run();
    assert.equal(result.voices.length, 1);
    const voice = result.voices[0];
    assert.deepEqual(Object.keys(voice), [
        "buffer", "loop", "playbackRate", "programSlotId", "actionIndex", "leafIndex",
        "busRouteNodeId", "matchIds", "objectRtpcNames", "busPathIds", "busVoiceVolumeActionControlled",
        "sourceEffects", "authoredBusVolumeDb", "authoredBusMakeUpGainDb", "authoredOutputBusVolumeDb",
        "voiceLimitReservationId", "getPlaybackRate", "getPlaybackRateAtVoicePitchCents", "spatial",
        "getGain", "getGainAtVoiceVolumeDb",
    ]);
    assert.equal(voice.buffer, h.buffers.get(1));
    assert.equal(voice.programSlotId, "2:1");
    assert.deepEqual(voice.objectRtpcNames, []);
    assert.equal(voice.spatial, false);
    assert.deepEqual(h.calls, [ [ "signal", "2:1", 2, 1, undefined ], [ "load", 1, h.parent.signal ] ]);
});

test("SFX descriptors name the game-object RTPCs their curves read, once each", async () =>
{
    const selection = Selection(1, {
        gainCurves: [ { rtpc: "speed" }, { rtpc: "master", scope: "global" } ],
        rtpcCurves: [ { rtpc: "speed", property: "pitch" }, { rtpc: 12, property: "volume" } ],
        sourceEffects: [ { rtpcCurves: [ { rtpc: "eq" } ] }, { driveRtpcCurve: { rtpc: "drive", scope: "object" } } ],
    });
    const { voices: [ voice ] } = await Harness([ selection ]).run();
    assert.deepEqual(voice.objectRtpcNames, [ "speed", "12", "eq", "drive" ]);
});

test("SFX descriptors retain authored zero values, arrays and all evaluator argument defaults", async () =>
{
    const effect = { rtpcCurves: [ { id: 8 } ] };
    const selection = Object.freeze(Selection(7, {
        playCount: 0, programSlotId: "slot", programBatchId: "batch", busRouteNodeId: "route",
        matchIds: [ "a" ], busPathIds: [ "b" ], busVoiceVolumeActionControlled: true,
        sourceEffects: [ effect ], authoredBusVolumeDb: -3, authoredBusMakeUpGainDb: 2,
        authoredOutputBusVolumeDb: -4, voiceLimitReservationId: "reservation", spatial: false,
        dryVolumeCurve: [], delayMs: 0, fadeInMs: 0, fadeCurve: 4, switchFadeInMs: 0,
        lowPass: 0, highPass: 0,
    }));
    const h = Harness([ selection ]);
    const evaluation = [];
    for (const name of [ "EvaluateGain", "EvaluatePlaybackRate", "EvaluateLowPass", "EvaluateHighPass", "EvaluateSourceEffectRTPC" ])
    {
        h.engine[name] = function(...args)
        {
            assert.equal(this, h.engine);
            evaluation.push([ name, ...args ]);
            return evaluation.length;
        };
    }
    const { voices: [ voice ] } = await h.run();
    assert.deepEqual(evaluation, [], "preparing descriptors does not evaluate their controls");
    for (const key of [ "playCount", "programSlotId", "programBatchId", "busRouteNodeId", "matchIds", "busPathIds",
        "busVoiceVolumeActionControlled", "sourceEffects", "authoredBusVolumeDb", "authoredBusMakeUpGainDb",
        "authoredOutputBusVolumeDb", "voiceLimitReservationId", "spatial", "dryVolumeCurve", "delayMs",
        "fadeInMs", "fadeCurve", "switchFadeInMs" ])
    {
        assert.equal(voice[key], selection[key], key);
    }
    assert.equal(voice.getGain(), 1);
    assert.equal(voice.getGainAtVoiceVolumeDb(-8, 12), 2);
    assert.equal(voice.getPlaybackRate(), 3);
    assert.equal(voice.getPlaybackRateAtVoicePitchCents(100, 13), 4);
    assert.equal(voice.getLowPass(), 5);
    assert.equal(voice.getLowPassAtAdditionalPercent(), 6);
    assert.equal(voice.getLowPassAtAdditionalPercent(20, 14), 7);
    assert.equal(voice.getHighPass(), 8);
    assert.equal(voice.getHighPassAtAdditionalPercent(), 9);
    assert.equal(voice.getHighPassAtAdditionalPercent(30, 15), 10);
    const curve = effect.rtpcCurves[0];
    assert.equal(voice.getSourceEffectRtpc(curve), 11);
    assert.equal(voice.getSourceEffectRtpc(curve, 16, true), 12);
    for (let index = 0; index < evaluation.length; index++)
    {
        assert.equal(evaluation[index][1], index < 10 ? selection : curve);
        assert.equal(evaluation[index][2], h.controls);
    }
    assert.deepEqual(evaluation, [
        [ "EvaluateGain", selection, h.controls, undefined, undefined ],
        [ "EvaluateGain", selection, h.controls, -8, 12 ],
        [ "EvaluatePlaybackRate", selection, h.controls, undefined, undefined ],
        [ "EvaluatePlaybackRate", selection, h.controls, 100, 13 ],
        [ "EvaluateLowPass", selection, h.controls, undefined ],
        [ "EvaluateLowPass", selection, h.controls, undefined, 0 ],
        [ "EvaluateLowPass", selection, h.controls, 14, 20 ],
        [ "EvaluateHighPass", selection, h.controls, undefined ],
        [ "EvaluateHighPass", selection, h.controls, undefined, 0 ],
        [ "EvaluateHighPass", selection, h.controls, 15, 30 ],
        [ "EvaluateSourceEffectRTPC", curve, h.controls, undefined, false ],
        [ "EvaluateSourceEffectRTPC", curve, h.controls, 16, true ],
    ]);
});

test("SFX descriptor closures retain live selection and controls with actual evaluators", async () =>
{
    const selection = Selection(1, { gainDb: 0 });
    const h = Harness([ selection ]);
    let gain = 0;
    let pitch = 0;
    h.controls.getVoiceVolumeDb = () => gain;
    h.controls.getVoicePitchCents = () => pitch;
    const { voices: [ voice ] } = await h.run();
    assert.equal(voice.getGain(), 1);
    assert.equal(voice.getPlaybackRate(), 1);
    gain = -6;
    pitch = 1200;
    selection.gainDb = -6;
    assert.equal(voice.getGain(), 10 ** (-12 / 20));
    assert.equal(voice.getPlaybackRate(), 2);
    assert.equal(voice.getGainAtVoiceVolumeDb(0), 10 ** (-6 / 20));
    assert.equal(voice.getPlaybackRateAtVoicePitchCents(0), 1);
    const failure = new Error("evaluator failure");
    h.engine.EvaluateGain = () =>
    {
        throw failure;
    };
    assert.throws(() => voice.getGain(), error => error === failure);
});

for (const [ label, effects, expected ] of [
    [ "absent", undefined, false ], [ "static", [ {} ], false ],
    [ "empty curves", [ { rtpcCurves: [] } ], false ],
    [ "drive", [ { driveRtpcCurve: {} } ], true ],
])
{
    test(`SFX source-effect evaluator inclusion: ${label}`, async () =>
    {
        const h = Harness([ Selection(1, { sourceEffects: effects }) ]);
        const { voices: [ voice ] } = await h.run();
        assert.equal(Object.hasOwn(voice, "getSourceEffectRtpc"), expected);
    });
}

test("SFX loaded leaves preserve order across rejected, aborted and empty buffer slots", async () =>
{
    const selections = [ Selection(1), Selection(2, { voiceLimitRejected: true }), Selection(3), Selection(4), Selection(5) ];
    const h = Harness(selections);
    const cancelled = new AbortController();
    cancelled.abort();
    h.signals.set("2:3", cancelled.signal);
    h.buffers.set(4, null);
    const { voices } = await h.run();
    assert.deepEqual(voices.map(voice => voice.buffer), [ h.buffers.get(1), h.buffers.get(5) ]);
    assert.deepEqual(h.calls.filter(call => call[0] === "load").map(call => call[1]), [ 1, 4, 5 ]);
    assert.deepEqual(h.calls.filter(call => call[0] === "signal").map(call => call[1]), [ "2:1", "2:3", "2:4", "2:5" ]);
});

test("SFX timed silence retains its shared carrier and zero duration without media loading", async () =>
{
    const h = Harness([ Selection(1, { silenceDurationMs: 0 }), Selection(2, { silenceDurationMs: 2500 }) ]);
    const carrier = {};
    let carrierCalls = 0;
    h.man._GetTimedSilenceAudioBuffer = () =>
    {
        carrierCalls++;
        return carrier;
    };
    const { voices } = await h.run();
    assert.deepEqual(voices.map(voice => voice.silenceDurationSeconds), [ 0, 2.5 ]);
    assert.ok(voices.every(voice => voice.buffer === carrier));
    assert.equal(carrierCalls, 2);
    assert.equal(h.calls.some(call => call[0] === "load"), false);
});

test("SFX unresolved programs are resolved then installed before loading the replacement selection", async () =>
{
    const first = Selection(1);
    const second = Selection(2);
    const h = Harness([ first, second ]);
    const resolved = [ { kind: "play", selections: [ first ] } ];
    const installed = [ { kind: "play", selections: [ second ] } ];
    h.engine.ResolveProgram = (name, controls) =>
    {
        assert.equal(name, "play");
        assert.equal(controls, h.controls);
        h.calls.push([ "resolve" ]);
        return resolved;
    };
    h.controls.installSfxProgram = program =>
    {
        assert.equal(program, resolved);
        h.calls.push([ "install" ]);
        return installed;
    };
    const { voices } = await h.man._LoadEventBuffer(1, "play", h.controls);
    assert.deepEqual(h.calls.map(call => call[0]), [ "resolve", "install", "signal", "load" ]);
    assert.equal(voices[0].buffer, h.buffers.get(2));
});

test("SFX empty resolved programs do not install or load", async () =>
{
    const h = Harness([]);
    assert.deepEqual(await h.run(), { voices: [] });
    assert.deepEqual(h.calls, []);
});

for (const disposition of [ "ordinary", "leaf-abort", "parent-abort", "abort-error" ])
{
    test(`SFX descriptor preparation preserves existing ${disposition} loading disposition`, async () =>
    {
        const h = Harness([ Selection(1) ]);
        const leaf = new AbortController();
        h.signals.set("2:1", leaf.signal);
        const failure = new Error("media failure");
        if (disposition === "abort-error") failure.name = "AbortError";
        h.man.LoadMedia = async () =>
        {
            if (disposition === "leaf-abort") leaf.abort();
            if (disposition === "parent-abort") h.parent.abort();
            throw failure;
        };
        if (disposition === "parent-abort" || disposition === "abort-error")
        {
            await assert.rejects(h.run, error => error === failure);
        }
        else
        {
            assert.deepEqual(await h.run(), { voices: [] });
        }
    });
}
