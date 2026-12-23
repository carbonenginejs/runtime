import { blue } from "../../npm/dist/blue/index.js";
import assert from "node:assert/strict";
import { test, beforeEach, afterEach } from "node:test";
import { readFileSync } from "node:fs";
import { CjsFormat } from "../../npm/dist/resource/format/CjsFormat.js";
import { StreamType } from "../../npm/dist/resource/consts/streamType.js";
import { blueEnums } from "../../npm/dist/blue/exposure/enums/CjsBlueEnumRegistry.js";
import { StreamType as VideoStreamType } from "../../npm/dist/core/platform/index.js";
import { CjsMp4Format } from "../../npm/dist/resource/formats/mp4/CjsMp4Format.js";
import { CjsWebmFormat } from "../../npm/dist/resource/formats/webm/CjsWebmFormat.js";
import { CjsOggFormat } from "../../npm/dist/resource/formats/ogg/CjsOggFormat.js";
import { CjsWavFormat } from "../../npm/dist/resource/formats/wav/CjsWavFormat.js";
import { RegisterDataFormat } from "../support/testDataRes.js";
import { BlueResMan } from "../../npm/dist/blue/resman/BlueResMan.js";
import "../support/frameLoop.js";

const { STREAM_AUDIO, STREAM_VIDEO, STREAM_AUDIO_VIDEO } = StreamType;

test("format stream declarations reuse Carbon flags and derive both checks", () => {
  assert.equal(StreamType, VideoStreamType);
  // Carbon registers no chooser or exposure for it (videoplayer/Metadata.h:255-260).
  assert.equal(blueEnums.HasEnum("videoplayer.StreamType"), false);
  assert.deepEqual(Reflect.ownKeys(StreamType), Object.keys(StreamType));
  assert.deepEqual(Object.values(StreamType), [1, 2, 3]);
  assert.equal(STREAM_AUDIO | STREAM_VIDEO, STREAM_AUDIO_VIDEO);
  for (const Format of [CjsMp4Format, CjsWebmFormat, CjsOggFormat]) {
    const raw = Format.outputs.raw;
    assert.equal(raw.outputStreams, STREAM_AUDIO_VIDEO);
    assert.equal(raw.hasVideo, true);
    assert.equal(raw.hasAudio, true);
  }
  assert.equal(CjsWavFormat.outputs.pcm.outputStreams, STREAM_AUDIO);
  assert.equal(CjsWavFormat.outputs.pcm.hasVideo, false);
  assert.equal(CjsWavFormat.outputs.pcm.hasAudio, true);
  assert.equal(CjsMp4Format.outputs.mp4Json.outputStreams, 0);
  assert.equal(CjsMp4Format.outputs.mp4Json.hasVideo, false);
  for (const outputStreams of [-1, 4, 1.5, "video", true, NaN]) {
    assert.throws(() => CjsFormat.defineOutputs({ packet: { default: true, outputStreams } }), /StreamType/);
  }
  const output = CjsFormat.defineOutputs({ packet: { default: true, outputStreams: STREAM_AUDIO } }).packet;
  output.outputStreams = STREAM_VIDEO;
  assert.equal(output.hasVideo, true);
  assert.equal(output.hasAudio, false, "checks cannot drift from the shared mask");
});

test("stream flags are not part of a resource's identity", () => {
  const manager = new BlueResMan();
  assert.equal(manager.GetResourceVariant({ outputStreams: STREAM_VIDEO, variant: "pinned" }), "");
  assert.equal(manager.GetResourceVariant({outputStreams:STREAM_AUDIO}), manager.GetResourceVariant({outputStreams:STREAM_VIDEO}));
});

test("stream flags reach the real Ogg reader as a request it does not decode with", async () => {
  const bytes = readFileSync(new URL("./runtime-resource/fixtures/ogg/sine-440.ogg", import.meta.url));
  {
    const manager = new BlueResMan({ source: { Read: () => bytes } });
    blue.resMan = manager;
    RegisterDataFormat(manager, "ogg", { Format: CjsOggFormat });
    try {
      for (const request of [{ outputStreams: STREAM_AUDIO }, { formatOptions: { outputStreams: STREAM_AUDIO } }]) {
        const resource = manager.GetResource(`res:/fixture-${Object.keys(request)[0]}.ogg`, { ...request, emit: "raw" });
        await manager.Ready(resource);
        const payload = resource.value;
        assert.equal(payload.mimeType, "audio/ogg");
        assert.equal(payload.metadata.outputStreams, STREAM_AUDIO);
        assert.equal(payload.metadata.tracks[0].streamType, STREAM_AUDIO);
      }
      const pcm = manager.GetResource("res:/fixture-pcm.ogg", { emit: "pcm", outputStreams: STREAM_AUDIO });
      await manager.Ready(pcm);
      assert.ok(pcm.value.data.length > 0);
    } finally {
      manager.Clear();
    }
  }
});

let previousManager;
beforeEach(() => { previousManager = blue.resMan; });
afterEach(() => { try { blue.resMan.Clear(); } finally { blue.resMan = previousManager; } });
