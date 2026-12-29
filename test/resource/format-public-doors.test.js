// The functions other layers use of a format are statics of its class, or exports of the package's ./format: each door gives
// what the function behind it gives.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { CjsBnkFormat } from "@carbonenginejs/resources/formats/bnk";
import { CjsCmfFormat } from "@carbonenginejs/resources/formats/cmf";
import { CjsGr2Format } from "@carbonenginejs/resources/formats/gr2";
import { CjsDxbcFormat } from "@carbonenginejs/resources/formats/dxbc";
import { CjsYamlFormat } from "@carbonenginejs/resources/formats/yaml";
import { readGlslBackendBlock, setWgslDeviceFeatures, toJsonAcyclic } from "@carbonenginejs/resources/format";
import * as animation from "../../node_modules/@carbonenginejs/resources/src/formats/cmf/core/animation.js";
import * as pack from "../../node_modules/@carbonenginejs/resources/src/formats/cmf/core/pack.js";
import { wwiseIdFromName } from "../../npm/dist/audio/index.js";

const bone = x => ({ position: [ x, 0, 0 ], orientation: [ 0, 0, 0, 1 ], scaleShear: [ 1, 0, 0, 0, 1, 0, 0, 0, 1 ] });

test("CjsCmfFormat's pose statics are cmf's functions", () =>
{
  const skeleton = [ { restPosition: [ 1, 2, 3 ], restOrientation: [ 0, 0, 0, 1 ], restScaleShear: [ 1, 0, 0, 0, 1, 0, 0, 0, 1 ] } ];
  assert.deepEqual(CjsCmfFormat.restPose([], skeleton), animation.restPose([], skeleton));

  const blend = format => format.blendPoses([ bone(0) ], [ bone(0) ], [ bone(4) ], [ 1 ], 0.5);
  assert.equal(blend(CjsCmfFormat)[0].position[0], 2);
  assert.deepEqual(blend(CjsCmfFormat), blend(animation));

  const add = format => format.blendAdditivePose([ bone(1) ], [ bone(1) ], [ bone(0) ], [ bone(4) ], [ 1 ], 1);
  assert.equal(add(CjsCmfFormat)[0].position[0], 5);
  assert.deepEqual(add(CjsCmfFormat), add(animation));
});

test("CjsCmfFormat packs vertex and index buffers as its writer does", () =>
{
  const decl = [ { usage: "Position", usageIndex: 0, type: "Float32", elementCount: 3, offset: 0 } ], vertex = { position: [ 1, 2, 3, 4, 5, 6 ] };
  assert.deepEqual(CjsCmfFormat.packVertexBuffer(decl, vertex), pack.packVertexBuffer(decl, vertex));
  assert.deepEqual([ ...CjsCmfFormat.packIndexBuffer([], [ 0, 1, 2 ]).bytes ], [ 0, 0, 1, 0, 2, 0 ]);
});

test("a format offers the enums its output or input names", () =>
{
  assert.equal(CjsCmfFormat.Usage.TexCoord, 4);
  assert.equal(CjsCmfFormat.ElementType.Float32, 0);
  assert.deepEqual(Object.keys(CjsCmfFormat.MeshTopology), [ "TriangleList", "PointList" ]);
  assert.equal(CjsCmfFormat.AnimationChannelTargetType.constructor, Object);
  assert.deepEqual(Object.keys(CjsCmfFormat.Interpolation), [ "Step", "Linear" ]);
  assert.equal(CjsDxbcFormat.OperandType.sampler, 6);
  assert.equal(Object.isFrozen(CjsCmfFormat.Usage), false);
});

test("the remaining doors are there", () =>
{
  assert.equal(typeof CjsGr2Format.readSections, "function");
  assert.equal(typeof CjsGr2Format.projectShared, "function");
  assert.equal(typeof readGlslBackendBlock, "function");
  assert.equal(typeof setWgslDeviceFeatures, "function");
  assert.deepEqual(CjsYamlFormat.createReader("a: 1", new CjsYamlFormat().GetConfiguration()).ReadRaw(), CjsYamlFormat.readRaw("a: 1"));
  assert.deepEqual(toJsonAcyclic({ a: new Uint8Array([ 1, 2 ]) }), { a: [ 1, 2 ] });
  assert.equal(wwiseIdFromName("english(us)"), CjsBnkFormat.wwise.wwiseIdFromName("english(us)"));
});

test("no package alias reaches a private file of a format", () =>
{
  const { imports } = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
  // Each names the resources package's subpath of the same name, never a file.
  const open = Object.entries(imports).filter(([ name, target ]) => name.startsWith("#resource/formats/")
    && target !== `@carbonenginejs/resources${name.slice("#resource".length)}`);
  assert.deepEqual(open, []);
});
