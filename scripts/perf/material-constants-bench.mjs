// Run from runtime/ after build:npm: node scripts/perf/material-constants-bench.mjs (env DRAWS, PARAMS, FRAMES, RUNS).
// CPU per frame for Tr2Material.UpdateConstants, GPU-free. A frame applies DRAWS materials x 2 stages, each stage
// with PARAMS live parameters (floats and vector4s, a third with dirty notification), the shape of a busy colour
// pass. Prints the median and spread over RUNS runs of FRAMES frames, and a checksum of every uploaded byte so the
// before and after builds can be shown to upload the same bytes.
import { Tr2Material, Tr2FloatParameter, Tr2Vector4Parameter } from "../../npm/dist/trinity/shader/index.js";
import { createHash } from "node:crypto";

const DRAWS = +(process.env.DRAWS || 400), PARAMS = +(process.env.PARAMS || 12), FRAMES = +(process.env.FRAMES || 300), RUNS = +(process.env.RUNS || 7);
const material = new Tr2Material();
const stages = [];
for (let d = 0; d < DRAWS * 2; d++)
{
  const size = PARAMS * 16 + 64, mirror = new Uint8Array(size), uploaded = new Uint8Array(size);
  const shaderParameters = [], shaderParametersWithNotification = [];
  for (let p = 0; p < PARAMS; p++)
  {
    const vector = p % 2 === 0;
    const value = vector ? new Tr2Vector4Parameter() : new Tr2FloatParameter();
    value.SetValue(vector ? [ d, p, d + p, 1 ] : d * 0.5 + p);
    const parameter = { sourceValue: value, registerIndex: 64 + p * 16, registerCount: vector ? 16 : 4 };
    (p % 3 === 2 ? shaderParametersWithNotification : shaderParameters).push(parameter);
  }
  stages.push({
    constantBuffer: { GetSize: () => size, Lock: () => ({ result: 0, data: uploaded }), Unlock: () => 0 },
    constantBufferDirty: true, constantMirror: mirror, shaderParameters, shaderParametersWithNotification, uploaded
  });
}
const context = {};
const frame = () => { for (let i = 0; i < stages.length; i++) material.UpdateConstants(1, stages[i], false, context); };
for (let i = 0; i < 50; i++) frame();
const results = [];
for (let r = 0; r < RUNS; r++)
{
  const t0 = process.hrtime.bigint();
  for (let f = 0; f < FRAMES; f++) frame();
  results.push(Number(process.hrtime.bigint() - t0) / 1e6 / FRAMES);
}
results.sort((a, b) => a - b);
const hash = createHash("sha256");
for (const stage of stages) hash.update(stage.uploaded);
console.log(JSON.stringify({ bench: "material-constants", draws: DRAWS, stages: stages.length, params: PARAMS, frames: FRAMES,
  msPerFrameMedian: +results[results.length >> 1].toFixed(4), min: +results[0].toFixed(4), max: +results.at(-1).toFixed(4),
  uploadSha256: hash.digest("hex").slice(0, 16) }));
