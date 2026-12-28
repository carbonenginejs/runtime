// EveSceneView::ViewInfo's factories and IsReflection (trinity/trinity/Eve/EveSceneView.h:31-59, EveSceneView.cpp:28-62).
import assert from "node:assert/strict";
import test from "node:test";
import { EveSceneViewInfo } from "../../npm/dist/trinity/index.js";
import { CullMode } from "../../npm/dist/trinityal/consts/index.js";
import { Tr2RenderReason } from "../../npm/dist/trinity/generated/trinityCore/enums.js";

test("a new view info has every flag off, the normal reason and clockwise culling (h:34-48)", () =>
{
  const view = new EveSceneViewInfo();
  assert.equal(view.reason, Tr2RenderReason.TR2RENDERREASON_NORMAL);
  assert.equal(view.cullMode, CullMode.CULLMODE_CW);
  for (const flag of [ "distortion", "sceneObjects", "temporal", "subsurfaceScattering", "gpuParticles", "lensflares" ]) assert.equal(view[flag], false, flag);
  assert.equal(view.lightView, null);
  assert.equal(view.IsReflection(), false);
});

test("main gathers everything, is temporal and takes distortion as asked (cpp:28-42)", () =>
{
  for (const distortion of [ true, false ])
  {
    const view = EveSceneViewInfo.main(distortion);
    assert.equal(view.reason, Tr2RenderReason.TR2RENDERREASON_NORMAL);
    assert.equal(view.cullMode, CullMode.CULLMODE_CW);
    assert.equal(view.distortion, distortion);
    for (const flag of [ "sceneObjects", "temporal", "subsurfaceScattering", "gpuParticles", "lensflares" ]) assert.equal(view[flag], true, flag);
    assert.equal(view.lightView, null);
    assert.equal(view.IsReflection(), false);
  }
});

test("reflectionFace is a reflection with no cull override, not temporal, lens flares as asked (cpp:44-62)", () =>
{
  for (const lensflares of [ true, false ])
  {
    const view = EveSceneViewInfo.reflectionFace(lensflares);
    assert.equal(view.reason, Tr2RenderReason.TR2RENDERREASON_REFLECTION);
    assert.equal(view.cullMode, CullMode.CULLMODE_NONE);
    for (const flag of [ "distortion", "sceneObjects", "temporal", "subsurfaceScattering", "gpuParticles" ]) assert.equal(view[flag], false, flag);
    assert.equal(view.lensflares, lensflares);
    assert.equal(view.lightView, null);
    assert.equal(view.IsReflection(), true);
  }
});
