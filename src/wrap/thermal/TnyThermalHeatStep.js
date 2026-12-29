import { meta } from "#schema";
import { TriRenderBatchMap } from "../../trinity/core/batch/TriRenderBatchMap.js";
import { TriRenderStep } from "../../trinity/renderJob/step/TriRenderStep.js";
import { TriStepRenderObject } from "../../trinity/renderJob/step/TriStepRenderObject.js";

/**
 * @typedef {import("../../trinity/shader/Tr2Material.js").Tr2Material} Tr2Material
 * @typedef {import("../../trinity/core/batch/Tr2RenderBatch.js").Tr2RenderBatch} Tr2RenderBatch
 */

/** The heated area types, by the channel each writes (skin R, garment G, hair B, emitter A). */
const HEATED = [ "skin", "garment", "hair", "emitter" ];

/** The group of glass, drawn first as a depth-only occluder, and of the additive layers, never drawn. */
const GLASS = 4, ADDITIVE = 5;

/** The technique the space scene's depth pass draws (EveSpaceSceneRenderDriver.depthPassTechnique). */
const DEPTH_TECHNIQUE = "Depth";

/** The batch vector an empty accumulator side returns. */
const NO_BATCHES = Object.freeze([]);

/**
 * The thermal heat pass over one renderable: `TriStepRenderObject`, drawing the renderable's batches through the
 * thermal heat effects as pixel-shader overrides, grouped by area type. Glass draws first through the occluder, so it
 * writes depth only; each heated type then draws through its channel's heat effect. The additive layers are not drawn.
 * A step marked `emitter` draws every batch through the emitter channel.
 *
 * Each batch's area type is its material's effect family, from the heat rows (`thermalRows.json`): the first row
 * with a family the effect file's name begins with, or the rows' fallback. Each effect path is classified once.
 *
 * Modelled on: TriStepRenderObject (trinity/trinity/RenderJob/TriStepRenderObject.h:16-39)
 * It extends the step and changes only how its batches are grouped and which override each group draws through.
 */
@meta.define({
    name: "TnyThermalHeatStep",
    chainTo: TriStepRenderObject
})
export class TnyThermalHeatStep extends TriStepRenderObject
{
    /**
     * The heat effects by group: the skin, garment, hair and emitter channels, then the glass occluder. Owned by the
     * helper that sets them.
     * @type {Array<Tr2Material|null>}
     */
    effects = [ null, null, null, null, null ];

    /** Whether every batch is an emitter's, drawn through the emitter channel. */
    emitter = false;

    /**
     * The area-type rows, ordered: each `{ group, families }`, the group an index into `effects` (or ADDITIVE).
     * @type {Array<{ group: number, families: string[] }>}
     */
    _rows = [];

    /** The one-renderable list handed to the batch collection, made once. */
    _renderables = [ null ];

    /** The group of a batch no row matches. */
    _fallback = 1;

    /**
     * Each effect path's group, classified once.
     * @type {Map<string, number>}
     */
    _groupOfPath = new Map();

    /**
     * Each group's batches this Execute, with an accumulator view over them for `RenderBatchesWithOverride`; made once.
     * @type {Array<{ list: Tr2RenderBatch[], view: object }>}
     */
    _groups = Array.from({ length: ADDITIVE + 1 }, () =>
    {
        const list = [];
        return { list, view: { GetBatches: () => list, GetGdprBatches: () => NO_BATCHES } };
    });

    /**
     * Takes the heat rows (`thermalRows.json`'s shape).
     * @param {{ areaTypes: Array<{ type: string, families: string[] }>, fallback: string }} rows The rows.
     * @returns {void}
     */
    SetRows(rows)
    {
        const groupOf = type => (type === "glass" ? GLASS : type === "additive" ? ADDITIVE : HEATED.indexOf(type));
        this._rows = rows.areaTypes.map(row => ({ group: groupOf(row.type), families: row.families }));
        this._fallback = groupOf(rows.fallback);
        this._groupOfPath.clear();
    }

    /**
     * A batch's group: its material's effect family by the rows.
     * @param {Tr2RenderBatch} batch The batch.
     * @returns {number} The group.
     */
    _GroupOf(batch)
    {
        const path = batch.material.effectFilePath;
        let group = this._groupOfPath.get(path);
        if (group !== undefined) return group;

        const name = path.slice(path.lastIndexOf("/") + 1).toLowerCase();
        group = this._fallback;
        for (let i = 0; i < this._rows.length && group === this._fallback; i++)
        {
            const families = this._rows[i].families;
            for (let j = 0; j < families.length; j++)
            {
                if (name.startsWith(families[j]))
                {
                    group = this._rows[i].group;
                    break;
                }
            }
        }
        this._groupOfPath.set(path, group);
        return group;
    }

    /**
     * Puts a batch vector's batches into their groups.
     * @param {Tr2RenderBatch[]} batches The batches.
     * @returns {void}
     */
    _Sort(batches)
    {
        for (let i = 0; i < batches.length; i++)
        {
            const batch = batches[i];
            this._groups[this.emitter ? 3 : this._GroupOf(batch)].list.push(batch);
        }
    }

    /**
     * `TriStepRenderObject.Execute` (TriStepRenderObject.cpp:43-72), drawing the enabled batch types' batches by group:
     * the glass through the occluder first, then each heated type through its channel's effect, each group through
     * Carbon's pixel-shader override (`RenderBatchesWithOverride`), which applies each batch's own rendering mode.
     * @adapted the batches are grouped by area type and each group draws through its own override, where Carbon's step draws each batch type through one.
     * @param {number} _realTime Real time in Blue ticks; unused.
     * @param {number} _simTime Simulation time in Blue ticks; unused.
     * @param {object} renderContext The render context the batches are collected and drawn through.
     * @returns {number} RS_OK.
     */
    Execute(_realTime, _simTime, renderContext)
    {
        if (!this.renderable) return TriRenderStep.Result.RS_OK;

        if (!this._batches) this._batches = new TriRenderBatchMap(TriStepRenderObject.allTypes);
        this._batches.SetTriPoolAllocator(renderContext.GetTriPoolAllocator());

        this._renderables[0] = this.renderable;
        this._batches.CollectFromRenderables(this._renderables);
        this._batches.Finalize();

        const typeEnabled = this._GetTypeEnabled();
        for (let i = 0; i < TriStepRenderObject.allTypes.length; i++)
        {
            if (!typeEnabled[i]) continue;
            const accumulator = this._batches.GetAccumulator(TriStepRenderObject.allTypes[i]);
            this._Sort(accumulator.GetGdprBatches());
            this._Sort(accumulator.GetBatches());
        }

        const glass = this._groups[GLASS];
        if (glass.list.length > 0) renderContext.RenderBatchesWithOverride(glass.view, this.effects[GLASS]);
        // The heated types draw with each batch's Depth technique, whose vertex stage wrote the scene depth in the depth
        // pass, so the EQUAL test meets the same positions; a batch without one wrote no depth and is not drawn.
        for (let group = 0; group < HEATED.length; group++)
        {
            const heated = this._groups[group];
            if (heated.list.length > 0) renderContext.RenderBatchesWithOverride(heated.view, this.effects[group], DEPTH_TECHNIQUE);
        }

        for (let group = 0; group < this._groups.length; group++) this._groups[group].list.length = 0;
        this._batches.Clear();
        this._renderables[0] = null;
        return TriRenderStep.Result.RS_OK;
    }
}
