import { blue as blueService } from "#blue/blue";
import { meta } from "#schema";
import { ITr2RenderNode } from "../../trinity/renderJob/node/ITr2RenderNode.js";
import { PixelFormat, TextureType } from "#resource/consts";
import { Tr2RenderTarget } from "../../trinity/core/device/Tr2RenderTarget.js";
import { Tr2TextureReference } from "../../trinity/core/Tr2TextureReference.js";
import { Tr2Effect } from "../../trinity/shader/Tr2Effect.js";
import { Tr2EffectStateManager } from "../../trinity/shader/Tr2EffectStateManager.js";
import { Tr2VariableStore } from "../../trinity/core/variable/Tr2VariableStore.js";
import { TriVariableContentType } from "../../trinity/generated/trinityCore/enums.js";
import { Tr2PostProcess2 } from "../../trinity/postProcess/Tr2PostProcess2.js";
import { Tr2PPGenericEffect } from "../../trinity/postProcess/effect/Tr2PPGenericEffect.js";
import { Tr2PPBloomEffect } from "../../trinity/postProcess/effect/Tr2PPBloomEffect.js";
import { Tr2PPFilmGrainEffect } from "../../trinity/postProcess/effect/Tr2PPFilmGrainEffect.js";
import { Tr2PPVignetteEffect } from "../../trinity/postProcess/effect/Tr2PPVignetteEffect.js";
import { vec4 } from "#math/vec4";
import { TnyThermalHeatStep } from "./TnyThermalHeatStep.js";
import thermalRows from "./thermalRows.json" with { type: "json" };

/** The heat effects, in the heat step's group order: the skin, garment, hair and emitter channels, then the occluder. */
const EFFECTS = [
    "res:/graphics/effect/cjs/thermal/thermalheat_red.fx",
    "res:/graphics/effect/cjs/thermal/thermalheat_green.fx",
    "res:/graphics/effect/cjs/thermal/thermalheat_blue.fx",
    "res:/graphics/effect/cjs/thermal/thermalheat_alpha.fx",
    "res:/graphics/effect/cjs/thermal/thermaloccluder.fx"
];

/** The thermal palette, the thermal post-process's generic effect. */
const PALETTE = "res:/graphics/effect/cjs/thermal/thermalpalette.fx";

/** The global the heat target is published as, for the thermal palette. */
const HEAT_MAP = "ThermalHeatMap";

/**
 * The thermal view's heat pass, as a render node: draws the held characters' and emitters' heat into its own heat
 * target against the scene's depth, and publishes the target as the global `ThermalHeatMap`, which the thermal palette
 * post effect samples. Each character's batches are grouped by area type (`thermalRows.json`, `TnyThermalHeatStep`),
 * each type writing one channel; each emitter writes the emitter channel; glass occludes. The palette turns the
 * channels into heat with the rows' values (`heat`).
 *
 * Set driver.sceneOverlay to this node, as for the outline helper, and switch the scene's post-process to the thermal
 * file while the view is on. The effects come from the shader compiler's library, as the outline's do.
 *
 * Custom: Carbon has no thermal view. It composes Carbon's render-object step, pixel-shader override and published
 * scene textures (as EveSpaceSceneRenderDriver publishes DepthMap).
 */
export class TnyThermalHelper extends ITr2RenderNode
{
    /**
     * Borrowed characters whose areas give heat by area type.
     * @type {Set<object>}
     */
    characters = new Set();

    /**
     * Borrowed emitters (flames, lamps, engines), each giving the emitter heat.
     * @type {Set<object>}
     */
    emitters = new Set();

    /**
     * The heat values by heated type, from the rows: the thermal palette's parameters.
     * @type {{ skin: number, garment: number, hair: number, emitter: number }}
     */
    heat = { ...thermalRows.heat };

    /**
     * Effect acquisition error retained for host inspection.
     * @type {Error|null}
     */
    error = null;

    /**
     * Effect acquisition result; false after failure or destruction.
     * @type {Promise<boolean>|null}
     */
    loading = null;

    /**
     * Owned heat effects, in the heat step's group order.
     * @type {Tr2Effect[]}
     */
    _effects = [];

    /**
     * Owned heat target, matching the scene depth's size.
     * @type {Tr2RenderTarget|null}
     */
    _target = null;

    /**
     * Rendering context that owns the heat target.
     * @type {object|null}
     */
    _context = null;

    /** Owned scratch the heat values pass through to the palette, which copies them. */
    _heatValues = vec4.create();

    /** Owned reference the heat target is published through. */
    _reference = new Tr2TextureReference();

    /** Whether every heat effect finished acquisition. */
    _ready = false;

    /** Whether owned render resources have been released. */
    _destroyed = false;

    /**
     * Owned heat step reused for each object.
     * @type {TnyThermalHeatStep}
     */
    _step = new TnyThermalHeatStep();

    /**
     * Starts resource-manager acquisition without changing a driver.
     * @param {object} [options] `rows`: heat rows of `thermalRows.json`'s shape, in place of the shipped ones.
     */
    constructor(options = {})
    {
        super();
        const rows = options.rows ? options.rows : thermalRows;
        this._step.SetRows(rows);
        this.heat = { ...rows.heat };
        // Registered empty now, as EveSpaceScene registers DepthMap (EveSpaceScene.cpp:192), so the palette finds the
        // variable when it maps its passes, whether or not a heat pass has run; Execute fills the reference.
        Tr2VariableStore.globalStore().RegisterVariableInternal(HEAT_MAP, TriVariableContentType.TRIVARIABLE_TEXTURE_RES, this._reference);
        this.loading = this._LoadEffects().then(() => !this._destroyed).catch(error =>
        {
            this.error = error;
            return false;
        });
    }

    /**
     * Acquires only through Blue; the application supplies resource routing.
     * @returns {Promise<void>} Completion of the operation.
     */
    async _LoadEffects()
    {
        const effects = await Promise.all(EFFECTS.map(async path =>
        {
            // The path is what lets IsGood reacquire after the resource expires.
            const effect = new Tr2Effect();
            effect.effectFilePath = path;
            effect.Initialize();
            await blueService.resMan.Ready(effect.effectResource);
            effect.RebuildCachedData();
            if (effect.shader) Tr2EffectStateManager.registerShaderHandles(effect.shader);
            return effect;
        }));
        if (this._destroyed)
        {
            for (let i = 0; i < effects.length; i++) effects[i].Destruct();
            return;
        }
        this._effects = effects;
        for (let i = 0; i < effects.length; i++) this._step.effects[i] = effects[i];
        this._ready = true;
    }

    /**
     * Accepts the scene overlay's inputs: two render-target dimensions and no outputs.
     * @param {object[]} dimensions Input render-target dimensions.
     * @param {object[]} outputs Named render outputs.
     * @returns {boolean}
     */
    Validate(dimensions, outputs)
    {
        return !this._destroyed && dimensions.length === 2 && outputs.length === 0 && dimensions[0].width > 0 && dimensions[0].height > 0;
    }

    /**
     * Draws the heat of the held objects into the heat target against the scene's published DepthMap, then publishes
     * the target as ThermalHeatMap.
     * @param {object[]} _destinations Frame render destinations; unused.
     * @param {object[]} _outputs Unused named render outputs.
     * @param {number} realTime Real frame timestamp in engine ticks.
     * @param {number} simTime Simulation frame timestamp in engine ticks.
     * @param {object} _rootTimer The root profile timer, unused.
     * @param {object} renderContext Active render context.
     * @returns {void}
     */
    Execute(_destinations, _outputs, realTime, simTime, _rootTimer, renderContext)
    {
        if (this._destroyed || !this._ready) return;
        // Every effect is asked, none skipped by an earlier answer, so none is left unrenewed.
        let good = true;
        for (let i = 0; i < this._effects.length; i++) if (!this._effects[i].IsGood()) good = false;
        if (!good) return;
        const variable = Tr2VariableStore.globalStore().FindVariable("DepthMap");
        const provider = variable ? variable.GetValue() : null;
        const depth = provider ? provider.GetTexture() : null;
        if (!depth || !depth.IsValid()) return;
        this._EnsureTarget(depth, renderContext);

        const esm = renderContext.GetEffectStateManager();
        esm.PushViewport();
        esm.PushRenderTarget__Current(0);
        esm.PushRenderTarget__Current(1);
        esm.PushDepthStencilBuffer__Current();
        try
        {
            esm.SetRenderTarget(0, this._target.GetRenderTarget());
            esm.SetRenderTarget(1, null);
            esm.SetDepthStencilBuffer(depth);
            esm.SetFullScreenViewport();
            // Colour only: cold everywhere, and the scene depth must survive for the EQUAL test.
            renderContext.Clear({ clearColor: true, color: [ 0, 0, 0, 0 ] });
            this._step.emitter = false;
            for (const object of this.characters)
            {
                this._step.renderable = object;
                this._step.Execute(realTime, simTime, renderContext);
            }
            this._step.emitter = true;
            for (const object of this.emitters)
            {
                this._step.renderable = object;
                this._step.Execute(realTime, simTime, renderContext);
            }
        }
        finally
        {
            this._step.renderable = null;
            esm.PopDepthStencilBuffer();
            esm.PopRenderTarget(1);
            esm.PopRenderTarget(0);
            esm.PopViewport();
        }

        // Published through the reference registered at construction: a texture variable holds a provider.
        this._reference.SetTexture(this._target.GetTexture());
    }

    /**
     * The thermal view's post-process, for the scene while the view is on: the thermal palette as its generic effect,
     * before upscaling, with this helper's heat values; then Carbon's own bloom, film grain and vignette, with their
     * defaults, as the camera look. The pooled targets the renderer chains its effects through
     * (Tr2PostProcessRenderer.RenderGenericEffects) need nothing more. The caller owns what it returns.
     * @returns {Tr2PostProcess2} The post-process.
     */
    CreatePostProcess()
    {
        const palette = new Tr2Effect();
        palette.effectFilePath = PALETTE;
        palette.Initialize();
        const heat = this.heat;
        palette.SetParameter__Vector4("ThermalHeatValues", vec4.set(this._heatValues, heat.skin, heat.garment, heat.hair, heat.emitter));

        const generic = new Tr2PPGenericEffect();
        generic.effect = palette;
        generic.executionSlot = Tr2PPGenericEffect.ExecutionSlot.BEFORE_UPSCALING;

        const post = new Tr2PostProcess2();
        post.genericEffect = generic;
        post.bloom = new Tr2PPBloomEffect();
        post.filmGrain = new Tr2PPFilmGrainEffect();
        post.vignette = new Tr2PPVignetteEffect();
        return post;
    }

    /**
     * Replaces the owned heat target when the depth size or rendering context changes.
     * @param {object} depth Scene depth texture.
     * @param {object} renderContext Active render context.
     * @returns {void}
     */
    _EnsureTarget(depth, renderContext)
    {
        const width = depth.GetWidth(), height = depth.GetHeight();
        if (this._target && this._context === renderContext && this._target.GetWidth() === width && this._target.GetHeight() === height) return;
        if (this._target) this._target.Destroy();
        this._target = new Tr2RenderTarget();
        this._context = renderContext;
        this._target.Create(width, height, 1, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM, 1, 0, 0, TextureType.TEX_TYPE_2D, renderContext);
        if (!this._target.IsValid()) throw new Error("Unable to create the thermal heat target.");
    }

    /**
     * Releases the owned target and effects; detaching the node from the driver is the caller's job.
     * @returns {void}
     */
    OnDestruct()
    {
        if (this._destroyed) return;
        this._destroyed = true;
        this._ready = false;
        this.characters.clear();
        this.emitters.clear();
        this._reference.SetTexture(null);
        if (this._target) this._target.Destroy();
        this._target = null;
        this._context = null;
        for (let i = 0; i < this._effects.length; i++) this._effects[i].Destruct();
        this._effects = [];
    }
}

meta.define(TnyThermalHelper, {
    name: "TnyThermalHelper",
    interfaces: [ ITr2RenderNode ]
});
