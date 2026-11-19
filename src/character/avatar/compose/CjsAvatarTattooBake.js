import { meta, type } from "#schema";
import { mat4 } from "#math/mat4";
import { vec4 } from "#math/vec4";
import { RenderingMode, TriBatchType } from "#consts/graphics";
import { TriRenderBatchMap } from "../../../trinity/core/batch/TriRenderBatchMap.js";
import { TriRenderStep } from "../../../trinity/renderJob/step/TriRenderStep.js";
import { Tr2Effect } from "../../../trinity/shader/Tr2Effect.js";
import { Tr2PerObjectDataSkinned } from "../../trinity/trinityCore/Tr2PerObjectDataSkinned.js";

/**
 * @typedef {import("../CjsAvatarDoll.js").CjsAvatarDoll} CjsAvatarDoll
 * @typedef {import("./CjsAvatarSources.js").CjsAvatarLayer} CjsAvatarLayer
 * @typedef {import("./CjsAvatarSources.js").CjsAvatarBake} CjsAvatarBake
 * @typedef {import("../../trinity/trinityCore/Tr2SkinnedModel.js").Tr2SkinnedModel} Tr2SkinnedModel
 */

// TriStepRenderObject's two file-scope statics (TriStepRenderObject.cpp:9-22), paired by index: batch type i is drawn
// under rendering mode i, and its enable flag gates the pair.
const ALL_TYPES = [
    TriBatchType.TRIBATCHTYPE_OPAQUE,
    TriBatchType.TRIBATCHTYPE_DECAL,
    TriBatchType.TRIBATCHTYPE_TRANSPARENT,
    TriBatchType.TRIBATCHTYPE_ADDITIVE
];

const RENDERING_MODES = [
    RenderingMode.RM_OPAQUE,
    RenderingMode.RM_DECAL,
    RenderingMode.RM_ALPHA,
    RenderingMode.RM_ALPHA_ADDITIVE
];

/** The joint index a joint the animation rig lacks maps to (`Tr2MeshBase::BindToRig`, Tr2MeshBase.cpp:172-195). */
const UNBOUND_JOINT = 0xffffffff;


/**
 * The tattoo bake: draws a doll's head meshes into the current render target through the projected layer's bake
 * effect, which writes the projection into head UV space. It is a step of the compositor's render job, whose steps set
 * the bake target, its viewport and its clear before it, as a render job's steps do for `TriStepRenderObject`; the
 * job then draws the layer over the result (`CjsAvatarCompositor`).
 *
 * Modelled on: TriStepRenderObject (trinity/trinity/RenderJob/TriStepRenderObject.h:16-39)
 * Its `.cpp:43-72` renders one renderable's
 * batches of each type under its standard states through an override effect. Two things it lacks are ours (extensions
 * register, docs ae05d84): only the meshes named by the data (the sex's `headSkinMeshes`) are drawn, and they are drawn
 * in bind pose (identity skinning and an identity world), so the bake does not depend on the pose or on where the
 * character stands. `WodBakingScene` renders with the object's own materials, so it is not the pattern.
 */
@meta.define({
    name: "CjsAvatarTattooBake",
    chainTo: TriRenderStep,
    members: [
        [ meta.ATTR, "renderable", meta.READWRITE ],
        [ meta.ATTR, "effectOverride", meta.READWRITE ],
        [ meta.ATTR, "renderOpaque", meta.READWRITE ],
        [ meta.ATTR, "renderDecal", meta.READWRITE ],
        [ meta.ATTR, "renderTransparent", meta.READWRITE ],
        [ meta.ATTR, "renderAdditive", meta.READWRITE ],
        [ meta.ATTR, "meshNames", meta.READWRITE ]
    ]
})
export class CjsAvatarTattooBake extends TriRenderStep
{

    /** The model drawn: the doll's (Carbon's `m_renderable`). */
    @type.object.ref("Tr2SkinnedModel")
    renderable = null;

    /** The bake effect every batch draws with (Carbon's `m_effectOverride`). */
    @type.object.ref("Tr2Effect")
    effectOverride = null;

    /** Carbon's `m_typeEnabled[0]`. */
    @type.boolean
    renderOpaque = true;

    /** Carbon's `m_typeEnabled[1]`. */
    @type.boolean
    renderDecal = true;

    /** Carbon's `m_typeEnabled[2]`. */
    @type.boolean
    renderTransparent = true;

    /** Carbon's `m_typeEnabled[3]`. */
    @type.boolean
    renderAdditive = true;

    /** The names of the meshes drawn; the model's others are left out of the bake. Ours. */
    @type.string.array()
    meshNames = [];

    /**
     * Carbon's `m_batches`, one accumulator per batch type; built on the first `Execute`, because ours reaches the pool
     * allocator through the render context (as our `TriStepRenderObject` does). Scratch filled and emptied in one call.
     * @type {TriRenderBatchMap|null}
     */
    _batches = null;

    /** The identity skinning palette the bake draws with, grown to the largest joint index drawn. */
    _identityPalette = new Float32Array(0);

    /**
     * A bake of one projected layer on a doll: its model, the meshes named, and the layer's bake effect
     * (`SetBake`).
     * @param {CjsAvatarDoll} doll The doll whose model is drawn.
     * @param {CjsAvatarLayer} layer The projected layer (`CjsAvatarSources.getProjectedLayers`).
     * @param {string[]} meshNames The meshes drawn: the sex's `headSkinMeshes`.
     * @returns {CjsAvatarTattooBake}
     */
    static bake(doll, layer, meshNames)
    {
        const bake = new CjsAvatarTattooBake();
        bake.__init__(doll.model);
        bake.meshNames = meshNames.slice();
        bake.SetBake(layer.bake);
        return bake;
    }

    /**
     * Carbon's `py__init__` (`TriStepRenderObject.cpp:74-77`): the renderable drawn.
     * @param {Tr2SkinnedModel|null} [renderable=null] The model.
     * @returns {void}
     */
    __init__(renderable = null)
    {
        this.renderable = renderable;
    }

    /**
     * Builds the override effect from a projected layer's bake: the bake effect by path, its textures by path (each
     * requested through resMan by its texture parameter), and its vector and float parameters. Ours.
     * @param {CjsAvatarBake} bake The bake.
     * @returns {void}
     */
    SetBake(bake)
    {
        const effect = new Tr2Effect();
        effect.SetEffectPathName(bake.effect);
        for (const name of Object.keys(bake.parameters))
        {
            const value = bake.parameters[name];
            if (typeof value === "number") effect.SetParameter(name, value);
            else effect.SetParameter__Vector4(name, vec4.fromValues(value[0], value[1], value[2], value[3]));
        }
        for (const name of Object.keys(bake.textures)) effect.SetResourceTexture2D(name, bake.textures[name]);
        this.effectOverride = effect;
    }

    /**
     * Collects the named meshes' batches in bind pose, then draws each enabled batch type under its paired standard
     * rendering mode through the override effect, and empties the accumulators, as Carbon's step does.
     * @adapted the bake draws only once its effect is good: it loads through resMan, so until then nothing is drawn and
     *   the step answers RS_IN_PROGRESS. Collection is ours (`_CollectBatches`): Carbon calls GetBatchesFromRenderables.
     * @param {number} realTime Carbon's realTime.
     * @param {number} simTime Carbon's simTime.
     * @param {object} renderContext The render context.
     * @returns {number} A `TriRenderStep.Result`.
     */
    Execute(realTime, simTime, renderContext)
    {
        if (!this.renderable) return TriRenderStep.Result.RS_OK;
        if (this.effectOverride !== null && !this.effectOverride.IsGood()) return TriRenderStep.Result.RS_IN_PROGRESS;

        if (!this._batches) this._batches = new TriRenderBatchMap(ALL_TYPES);
        this._batches.SetTriPoolAllocator(renderContext.GetTriPoolAllocator());

        this._CollectBatches();
        this._batches.Finalize();

        const esm = renderContext.GetEffectStateManager();
        const typeEnabled = [ this.renderOpaque, this.renderDecal, this.renderTransparent, this.renderAdditive ];
        for (let i = 0; i < ALL_TYPES.length; i++)
        {
            if (!typeEnabled[i]) continue;
            esm.ApplyStandardStates(RENDERING_MODES[i]);
            renderContext.RenderBatchesWithOverride(this._batches.GetAccumulator(ALL_TYPES[i]), this.effectOverride);
        }

        this._batches.Clear();
        return TriRenderStep.Result.RS_OK;
    }

    /**
     * Collects the model's batches of every type, with only the named meshes displayed and every joint at the
     * identity, then puts each mesh's display back. The per-object data is the interior skinned object's
     * (`Tr2IntSkinnedObject::GetPerObjectDataGpuSkinning`, Tr2IntSkinnedObject.cpp:315-349) with an identity world,
     * mirror and palette and no lights; the model takes it as `Tr2SkinnedObject` hands it (`Tr2SkinnedObject.cpp:592-601`).
     * Ours (both additions), moved from Graphene's `tattoos.js:95-114`, which held the head in bind pose by giving it
     * identity joints and showed only the face-skin meshes.
     * @returns {void}
     */
    _CollectBatches()
    {
        const model = this.renderable, meshes = model.GetMeshes(), displayed = [];
        for (const mesh of meshes)
        {
            displayed.push(mesh.display);
            mesh.display = this.meshNames.includes(mesh.name);
        }

        const accumulator = this._batches.GetAccumulator(TriBatchType.TRIBATCHTYPE_OPAQUE);
        const data = Tr2PerObjectDataSkinned.alloc(accumulator, "Tr2InteriorPerObjectPSData");
        const palette = this._GetIdentityPalette(meshes);
        data.SetSkinningMatrices(palette.length / 12, palette);
        data.SetWorldMatrix(CjsAvatarTattooBake.identity);
        data.SetMirrorMatrix(CjsAvatarTattooBake.identity);
        data.ps.GetData().fill(0);

        for (const batchType of ALL_TYPES) model.GetBatches(this._batches.GetAccumulator(batchType), batchType, CjsAvatarTattooBake.identity, data);

        for (let i = 0; i < meshes.length; i++) meshes[i].display = displayed[i];
    }

    /**
     * An identity skinning palette (packed 3x4 rows) covering every joint the displayed meshes' areas map to.
     * @param {object[]} meshes The model's meshes.
     * @returns {Float32Array}
     */
    _GetIdentityPalette(meshes)
    {
        let count = 1;
        for (const mesh of meshes)
        {
            if (!mesh.display) continue;
            for (const batchType of ALL_TYPES)
            {
                const areas = mesh.GetAreas(batchType);
                if (!areas) continue;
                for (const area of areas)
                {
                    const mapping = area.GetJointMappingAnimRig();
                    if (mapping === null) continue;
                    for (const joint of mapping) if (joint !== UNBOUND_JOINT && joint + 1 > count) count = joint + 1;
                }
            }
        }
        if (this._identityPalette.length < count * 12)
        {
            this._identityPalette = new Float32Array(count * 12);
            for (let i = 0; i < this._identityPalette.length; i += 12) this._identityPalette[i] = this._identityPalette[i + 5] = this._identityPalette[i + 10] = 1;
        }
        return this._identityPalette;
    }

    /** The identity world and mirror of the bind pose. */
    static identity = mat4.create();

}
