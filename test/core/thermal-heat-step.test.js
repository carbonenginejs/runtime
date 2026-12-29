// TnyThermalHeatStep: the thermal heat pass over one renderable groups its batches by area type from the heat rows
// (each material's effect family), draws the glass through the occluder first, then each heated type through its
// channel's heat effect, each group through RenderBatchesWithOverride, and never draws the additive layers. The heated
// types draw with each batch's Depth technique, the one that wrote the scene depth; the occluder with the default. An
// emitter step draws every batch through the emitter channel.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { TnyThermalHeatStep } from "../../npm/dist/wrap/thermal/TnyThermalHeatStep.js";
import { TriStepRenderObject } from "../../npm/dist/trinity/renderJob/step/TriStepRenderObject.js";

const rows = JSON.parse(readFileSync(new URL("../../src/wrap/thermal/thermalRows.json", import.meta.url), "utf8"));

const batch = (id, file) => ({ id, material: { effectFilePath: `res:/graphics/effect/cjs/interior/${file}.fx` } });

/** A step whose batch map hands out the given batches, and a context recording each override draw. */
function stepWith(batches, emitter = false)
{
    const step = new TnyThermalHeatStep();
    step.SetRows(rows);
    step.emitter = emitter;
    step.effects = [ "red", "green", "blue", "alpha", "occluder" ];
    step.renderable = {};
    const opaque = { GetGdprBatches: () => [], GetBatches: () => batches }, empty = { GetGdprBatches: () => [], GetBatches: () => [] };
    let collected = 0;
    step._batches = {
        SetTriPoolAllocator() {}, Finalize() {}, Clear() {},
        CollectFromRenderables(list) { collected = list.length; },
        GetAccumulator: type => (type === TriStepRenderObject.allTypes[0] ? opaque : empty)
    };
    const draws = [];
    const context = {
        GetTriPoolAllocator: () => null,
        RenderBatchesWithOverride(view, effect, technique)
        {
            assert.deepEqual(view.GetGdprBatches(), []);
            draws.push([ effect, view.GetBatches().map(b => b.id), technique ]);
            return true;
        }
    };
    return { step, context, draws, collected: () => collected };
}

test("a character's batches draw by area type: glass occludes first, then skin, garment and hair channels; additive never", () =>
{
    const { step, context, draws, collected } = stepWith([
        batch("body", "skinnedavatarbrdfsinglepassskin_double"),
        batch("shirt", "skinnedavatarbrdf"),
        batch("hair", "skinnedavatarhair_detailed"),
        batch("visor", "glassshader"),
        batch("wet", "eyewetnessshader"),
        batch("eye", "eyeshader"),
        batch("pants", "skinnedavatarbrdflinear"),
        batch("portrait", "portraitbasicadditive")
    ]);
    step.Execute(0, 0, context);
    assert.equal(collected(), 1, "one renderable collected");
    assert.deepEqual(draws, [
        [ "occluder", [ "visor" ], undefined ],
        [ "red", [ "body", "eye" ], "Depth" ],
        [ "green", [ "shirt", "pants" ], "Depth" ],
        [ "blue", [ "hair" ], "Depth" ]
    ]);
});

test("the groups empty between objects, so the next object starts clean", () =>
{
    const { step, context, draws } = stepWith([ batch("body", "skinnedavatarskin") ]);
    step.Execute(0, 0, context);
    step.Execute(0, 0, context);
    assert.deepEqual(draws, [ [ "red", [ "body" ], "Depth" ], [ "red", [ "body" ], "Depth" ] ]);
});

test("an emitter draws every batch through the emitter channel", () =>
{
    const { step, context, draws } = stepWith([ batch("flame", "skinnedavatarbrdf"), batch("glass", "glassshader") ], true);
    step.Execute(0, 0, context);
    assert.deepEqual(draws, [ [ "alpha", [ "flame", "glass" ], "Depth" ] ]);
});

test("the thermal post-process: the palette as its generic effect before upscaling, with the rows' heat values, then Carbon's bloom, film grain and vignette", async () =>
{
    const { TnyThermalHelper } = await import("../../npm/dist/wrap/thermal/TnyThermalHelper.js");
    const { Tr2PPGenericEffect } = await import("../../npm/dist/trinity/postProcess/effect/Tr2PPGenericEffect.js");
    const helper = new TnyThermalHelper();
    await helper.loading;
    const post = helper.CreatePostProcess();
    const generic = post.genericEffect;
    assert.equal(generic.executionSlot, Tr2PPGenericEffect.ExecutionSlot.BEFORE_UPSCALING);
    assert.equal(generic.effect.effectFilePath, "res:/graphics/effect/cjs/thermal/thermalpalette.fx");
    const values = generic.effect.GetParameterByName("ThermalHeatValues").value;
    assert.deepEqual(Array.from(values), [ rows.heat.skin, rows.heat.garment, rows.heat.hair, rows.heat.emitter ].map(Math.fround));
    assert.ok(post.bloom && post.filmGrain && post.vignette, "Carbon's camera look");
    helper.Destruct();
});
