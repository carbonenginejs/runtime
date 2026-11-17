import test from "node:test";
import assert from "node:assert/strict";
import { CjsPaperDollBodyComposer, CjsPaperDollComposition, CjsPaperDollDefinition, PaperDollTarget } from "../../../npm/dist/character/index.js";
import { Tr2Effect, Tr2Renderer, Tr2RenderContext_GetMainThreadRenderContext, TriDevice } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import "../../support/frameLoop.js";

/** A compositor recording draws, targets and how each base was made. */
class StubCompositor
{
  draws = [];
  made = 0;
  async Texture(path) { return { path, cutoutX: 0, cutoutY: 0, cutoutWidth: 1, cutoutHeight: 1, width: 2048, height: 2048 }; }
  effect(kind, source) { const effect = new Tr2Effect(); Object.assign(effect, { kind, source }); return effect; }
  async Copy(source) { const effect = this.effect("copy", source); effect.bound = null; effect.GetResourceByName = () => ({ SetResource: value => { effect.bound = value; } }); return effect; }
  async Simple(source) { return this.effect("simple", source); }
  TargetTexture(width, height, mips) { const index = this.made++; return { target: { index, width, height, mips }, resource: { index } }; }
  Draw(target, width, height, value, region, clear = false, writeRGBA = clear) { this.draws.push({ target: target.index, width, height, value, clear, writeRGBA }); }
  Finish() {}
}

async function prepared()
{
  const build = { report: {}, CheckActive() {}, Ready: value => value };
  const composition = new CjsPaperDollComposition(null, new AbortController().signal);
  const compositor = composition.compositor = new StubCompositor();
  // The skin target's body output, which the body diffuse copies.
  composition.AddOutput({ target: PaperDollTarget.SKIN, region: "body", channel: "DiffuseMap", width: 2048, height: 2048, base: () => null });
  // A garment answering the body diffuse with its detail and the cut mask with its masks.
  const garment = { DiffuseMap: { effect: "detail", region: Float32Array.of(0, .5, .5, .5) }, CutMaskMap: [ { effect: "mask", region: Float32Array.of(0, .5, .25, .25) } ] };
  composition.SetSource("topMiddle", { GetLayers: (value, region, channel) => region !== "body" || !value.option ? []
    : channel === "DiffuseMap" ? [ garment.DiffuseMap ] : channel === "CutMaskMap" ? garment.CutMaskMap : [] });
  const bound = { diffuse: [], cutMask: [] };
  const body = new CjsPaperDollBodyComposer(composition, build);
  await body.Prepare(new CjsPaperDollDefinition(), "res:/graphics/character/female/basebody/body_d.png",
    [ resource => bound.diffuse.push(resource.index) ], [ resource => bound.cutMask.push(resource.index) ]);
  return { composition, compositor, body, bound };
}

test("the body target is the foundation body diffuse's size: a diffuse over the skin's body output, and a white cut mask", async () =>
{
  const { composition, compositor, body } = await prepared();
  assert.deepEqual([ body.width, body.height ], [ 2048, 2048 ]);
  const [ diffuse, cutMask ] = composition._rows.filter(row => row.target === PaperDollTarget.BODY);
  assert.deepEqual([ diffuse.channel, diffuse.mips, cutMask.channel, cutMask.mips, cutMask.list ], [ "DiffuseMap", true, "CutMaskMap", true, "order" ]);
  // The first draw is the definition's state: each base into the cleared target, writing RGBA.
  const bases = compositor.draws.filter(draw => draw.clear);
  assert.deepEqual(bases.map(draw => [ draw.value.kind, draw.writeRGBA ]), [ [ "copy", true ], [ "simple", true ] ]);
  assert.equal(bases[0].value.bound, composition.GetOutput(PaperDollTarget.SKIN, "body", "DiffuseMap"));
  assert.equal(bases[1].value.source.path, "dynamic:/color/1,1,1,1");
});

test("a part the capture hands over draws its diffuse and cuts the mask; one it does not hand over draws nothing", async () =>
{
  const { compositor, body, bound } = await prepared();
  compositor.draws.length = 0;
  body.Apply({ topMiddle: { option: "shirtaf01" }, lists: { order: [ "topMiddle" ] } });
  assert.deepEqual(compositor.draws.filter(draw => !draw.clear).map(draw => draw.value), [ "detail", "mask" ]);
  assert.equal(bound.diffuse.length, 1);
  assert.equal(bound.cutMask.length, 1);
  compositor.draws.length = 0;
  // Suppressed: not in the ready list.
  body.Apply({ topMiddle: { option: "shirtaf01" }, lists: { order: [] } });
  assert.deepEqual(compositor.draws.filter(draw => !draw.clear), []);
});

function dependantFixture(t)
{
  const composition = new CjsPaperDollComposition(null, new AbortController().signal);
  const compositor = composition.compositor, calls = [], released = [], outputs = [];
  t.mock.method(compositor.blitter, "Destruct", () => released.push("blitter"));
  t.mock.method(compositor, "TargetTexture", (width, height, mips) =>
  {
    calls.push([ "target", width, height, mips ]);
    const target = { Dispose() { released.push(target); } };
    const output = { target, resource: {}, width, height };
    outputs.push(output);
    compositor.targets.push(target);
    return output;
  });
  t.mock.method(compositor, "Draw", (...args) => calls.push([ "draw", ...args ]));
  t.mock.method(compositor, "Finish", target => calls.push([ "finish", target ]));
  t.after(() => composition.Destruct());
  const body = new CjsPaperDollBodyComposer(composition, { Ready: value => value });
  return { composition, compositor, body, calls, outputs, released };
}

test("a real dependant target participates in shared native lifetime, revisions and release notifications", t =>
{
  const context = Tr2RenderContext_GetMainThreadRenderContext(), previousAL = context.GetRenderContextAL();
  const resources = TriDevice._resourcesRegistered, generations = TriDevice._registeredGenerations, activeTime = TriDevice.activeTime;
  const al = new Tr2RenderContextALStub();
  let composition;
  t.after(() =>
  {
    composition?.Destruct();
    context.SetRenderContextAL(previousAL);
    al.Destroy();
    TriDevice._resourcesRegistered = resources;
    TriDevice._registeredGenerations = generations;
    TriDevice.activeTime = activeTime;
  });
  TriDevice._resourcesRegistered = [];
  TriDevice._registeredGenerations = [];
  TriDevice.activeTime = 1000 * 10000000;
  al.CreateDevice({ mode: { width: 64, height: 64 } });
  context.SetRenderContextAL(al);
  t.mock.method(Tr2Renderer, "IsResourceCreationAllowed", () => true);
  composition = new CjsPaperDollComposition(context, new AbortController().signal);
  const c = composition.compositor, body = new CjsPaperDollBodyComposer(composition, {});
  const resource = body.CreateDependantDiffuse({ diffuseSize: [ 16, 8 ] });
  assert.equal(c.targets.length, 1);
  const target = c.targets[0], surface = target.GetRenderTarget();
  assert.equal(resource.GetTexture(), surface);
  assert.equal(target.GetMipCount(), 5);
  assert.equal(c._targetListeners.get(target).bits, ~0);
  assert.equal(c._targetRevisions.get(target), 0);
  assert.ok(TriDevice._resourcesRegistered.includes(target));
  t.mock.method(c.blitter, "Draw__Effect", () => true);
  for (const name of [ "BeginFrame", "EndFrame", "BeginRenderContext", "EndRenderContext" ])
    t.mock.method(Tr2Renderer, name, () => {});
  body.ApplyDependantDiffuse(resource, { effect: {}, region: Float32Array.of(0, 0, 1, 1) });
  assert.equal(c._targetRevisions.get(target), 1);
  assert.equal(resource.GetTexture(), surface, "drawing retains the borrowed resource's native target");
  const dispose = target.Dispose;
  let releases = 0;
  t.mock.method(target, "Dispose", function(...args) { releases++; return dispose.apply(this, args); });
  composition.Destruct();
  composition.Destruct();
  assert.equal(releases, 1);
  assert.equal(surface.IsValid(), false);
  assert.deepEqual(c.targets, []);
  assert.equal(c._targetRevisions.size, 0);
});

test("dependant diffuse targets retain independent library sizes and stable resources on the shared compositor", t =>
{
  const f = dependantFixture(t), entry = { diffuseSize: [ 128, 256 ] };
  const first = f.body.CreateDependantDiffuse(entry);
  const second = f.body.CreateDependantDiffuse({ diffuseSize: [ 512, 64 ] });
  assert.equal(first, f.outputs[0].resource);
  assert.equal(second, f.outputs[1].resource);
  assert.notEqual(first, second);
  assert.deepEqual(f.calls, [ [ "target", 128, 256, true ], [ "target", 512, 64, true ] ]);
  entry.diffuseSize[0] = 1;
  const effect = {}, region = Float32Array.of(.125, .25, .5, .25);
  f.calls.length = 0;
  assert.equal(f.body.ApplyDependantDiffuse(first, { effect, region }), true);
  assert.equal(f.body.ApplyDependantDiffuse(second, { effect, region }), true);
  assert.deepEqual(f.calls, [
    [ "draw", f.outputs[0].target, 128, 256, effect, region, true, true ], [ "finish", f.outputs[0].target ],
    [ "draw", f.outputs[1].target, 512, 64, effect, region, true, true ], [ "finish", f.outputs[1].target ]
  ]);
  assert.equal(f.calls[0][5], region, "the source crop is forwarded unchanged");
  assert.equal(f.body.ApplyDependantDiffuse(first, { effect: {}, region }), true);
  assert.equal(f.outputs.length, 2, "new supplies draw into the existing target");
  assert.deepEqual(f.released, []);
  f.composition.Destruct();
  f.composition.Destruct();
  assert.deepEqual(f.released, [ f.outputs[0].target, f.outputs[1].target, "blitter" ]);
});

test("absent dependant diffuse is a no-op and a present diffuse requires an owned resource", t =>
{
  const f = dependantFixture(t), resource = f.body.CreateDependantDiffuse({ diffuseSize: [ 16, 8 ] });
  f.calls.length = 0;
  assert.equal(f.body.ApplyDependantDiffuse(resource, null), false);
  assert.deepEqual(f.calls, []);
  assert.throws(() => f.body.ApplyDependantDiffuse({}, { effect: {}, region: Float32Array.of(0, 0, 1, 1) }), TypeError);
  assert.deepEqual(f.calls, []);
});

for (const stage of [ "Draw", "Finish" ])
{
  test(`dependant diffuse preserves ${stage} failure without running later operations or disposing its target`, t =>
  {
    const f = dependantFixture(t), resource = f.body.CreateDependantDiffuse({ diffuseSize: [ 16, 8 ] });
    const error = Error(stage + " failed");
    t.mock.method(f.compositor, stage, () => { f.calls.push([ stage ]); throw error; });
    f.calls.length = 0;
    assert.throws(() => f.body.ApplyDependantDiffuse(resource, { effect: {}, region: Float32Array.of(0, 0, 1, 1) }), value => value === error);
    assert.deepEqual(f.calls.map(call => call[0]), stage === "Draw" ? [ "Draw" ] : [ "draw", "Finish" ]);
    assert.deepEqual(f.released, []);
    assert.equal(f.outputs.length, 1);
  });
}
