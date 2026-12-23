// Tr2RenderNodeEffect::Execute (trinity/trinity/Tr2RenderNodeEffect.cpp:51-115): each source renders into a temporary
// texture from the global pool, which the effect reads, or the effect reads the source's named output; the effect
// draws into the destinations; then every source parameter and output is cleared. Expected values are written from
// the Carbon source.
import assert from "node:assert/strict";
import { test } from "node:test";
import "../../npm/dist/trinity/index.js";
import { Tr2RenderNodeEffect } from "../../npm/dist/trinity/renderJob/index.js";
import { Tr2Renderer } from "../../npm/dist/trinity/core/Tr2Renderer.js";
import { TriViewport } from "../../npm/dist/trinity/core/index.js";
import { MainStubContext, StubTarget } from "../support/stubContext.js";

function node()
{
  const effectNode = new Tr2RenderNodeEffect();
  const parameters = [];
  effectNode.effect = { SetParameter__TextureAL: (name, texture) => parameters.push([ name, texture ]) };
  const rendered = [];
  const named = StubTarget(4, 4);
  const source = {
    Execute(targets, outputs, realTime, simTime, rootTimer)
    {
      // The temporary texture goes back to the pool when Execute ends, so its size is read here.
      const target = targets[0];
      rendered.push({ target, width: target.GetWidth(), height: target.GetHeight(), format: target.GetFormat(), outputs: outputs.length, realTime, simTime, rootTimer });
      outputs[0].texture = named;
    }
  };
  effectNode.AddSource("MainMap", source);
  effectNode.AddSource("DepthMap", source, "Depth");
  return { effectNode, parameters, rendered, named, source };
}

function recordDraws(t)
{
  const draws = [];
  const draw = Tr2Renderer.DrawTexture__EffectTexCoords;
  Tr2Renderer.DrawTexture__EffectTexCoords = (context, effect, tl, br) => { draws.push([ effect, [ ...tl ], [ ...br ] ]); return true; };
  t.after(() => { Tr2Renderer.DrawTexture__EffectTexCoords = draw; });
  return draws;
}

test("each source renders into a pool texture the size and format of the first destination", t =>
{
  const context = MainStubContext();
  const draws = recordDraws(t);
  const { effectNode, parameters, rendered, named } = node();
  const destination = StubTarget(64, 32);
  const timer = { id: "timer" };

  effectNode.Execute([ destination ], [], 5, 6, timer, context);

  assert.equal(rendered.length, 1, "one source, rendered once");
  const temp = rendered[0].target;
  assert.equal(rendered[0].width, 64);
  assert.equal(rendered[0].height, 32);
  assert.equal(rendered[0].format, destination.GetFormat());
  assert.deepEqual([ rendered[0].outputs, rendered[0].realTime, rendered[0].simTime, rendered[0].rootTimer ], [ 1, 5, 6, timer ]);

  // cpp:76-87 bind the temporary texture and the named output; cpp:101-107 clear both after the draw.
  assert.deepEqual(parameters, [ [ "MainMap", temp ], [ "DepthMap", named ], [ "MainMap", null ], [ "DepthMap", null ] ]);
  assert.deepEqual(draws, [ [ effectNode.effect, [ 0, 0 ], [ 1, 1 ] ] ]);
  assert.equal(effectNode.sources[0].outputs[0].texture, null, "cpp:108-114 clears the outputs");
});

test("a viewport sizes the source texture (cpp:61-65)", t =>
{
  MainStubContext();
  recordDraws(t);
  const { effectNode, rendered } = node();
  const viewport = new TriViewport();
  viewport.width = 16;
  viewport.height = 8;
  effectNode.viewport = viewport;

  effectNode.Execute([ StubTarget(64, 32) ], [], 0, 0, null, MainStubContext());

  assert.equal(rendered[0].width, 16);
  assert.equal(rendered[0].height, 8);
});
