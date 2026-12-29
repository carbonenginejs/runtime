import { meta, type } from "#schema";
import { mat4 } from "#math/mat4";
import { TriBatchType } from "#consts/graphics";
import { TriRenderBatchMap } from "../../../trinity/core/batch/TriRenderBatchMap.js";
import { TriRenderStep } from "../../../trinity/renderJob/step/TriRenderStep.js";
import { TriStepRenderObject } from "../../../trinity/renderJob/step/TriStepRenderObject.js";
import { Tr2Effect } from "../../../trinity/shader/Tr2Effect.js";
import { Tr2PerObjectDataSkinned } from "../../trinity/trinityCore/Tr2PerObjectDataSkinned.js";

/**
 * @typedef {import("../CjsAvatarDoll.js").CjsAvatarDoll} CjsAvatarDoll
 * @typedef {import("./CjsAvatarSources.js").CjsAvatarLayer} CjsAvatarLayer
 * @typedef {import("./CjsAvatarSources.js").CjsAvatarBake} CjsAvatarBake
 * @typedef {import("../../trinity/trinityCore/Tr2SkinnedModel.js").Tr2SkinnedModel} Tr2SkinnedModel
 */

/** The joint index a joint the animation rig lacks maps to (`Tr2MeshBase::BindToRig`, Tr2MeshBase.cpp:172-195). */
const UNBOUND_JOINT = 0xffffffff;

/**
 * The tattoo bake: Carbon's `TriStepRenderObject`, drawing a doll's model (`model`) into the current render target
 * through the projected layer's bake effect (`effectOverride`), which writes the projection into head UV space. It is a
 * step of the compositor's render job, whose steps set the bake target, its viewport and its clear before it; the job
 * then draws the layer over the result (`CjsAvatarCompositor`).
 *
 * Modelled on: TriStepRenderObject (trinity/trinity/RenderJob/TriStepRenderObject.h:16-39)
 * It extends the step and changes only how batches are collected. Three things the step lacks are ours: only the
 * meshes named by the data (the sex's `headSkinMeshes`) are drawn; they are drawn in bind pose (identity skinning
 * and an identity world), so the bake does not depend on the pose or on where the character stands; and the model
 * is held in the bake's own `model`, since Carbon's step draws an `ITr2Renderable` (`renderable`) and a
 * `Tr2SkinnedModel` is not one.
 */
@meta.define({
    notOwned: [
        "model"
    ],
    name: "CjsAvatarTattooBake",
    chainTo: TriStepRenderObject,
    members: [
        [ meta.ATTR, "model", meta.READWRITE ],
        [ meta.ATTR, "meshNames", meta.READWRITE ]
    ]
})
export class CjsAvatarTattooBake extends TriStepRenderObject
{
    /**
     * @type {Tr2SkinnedModel|null} The doll's model the bake draws; held, not owned: the doll's, which ends it.
     * `renderable` stays empty. Ours: Carbon's `Tr2SkinnedModel` is not an `ITr2Renderable` (Tr2SkinnedModel.h:21-25),
     * the type of the step's `renderable` (TriStepRenderObject.h:31).
     */
    @type.object.ref("Tr2SkinnedModel")
    model = null;

    /** The names of the meshes drawn; the model's others are left out of the bake. Ours. */
    @type.string.array()
    meshNames = [];

    /** The identity skinning palette the bake draws with, grown to the largest joint index drawn. */
    _identityPalette = new Float32Array(0); // alloc: this bake's own palette, grown by its draw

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
        bake.model = doll.model;
        bake.meshNames = meshNames.slice();
        bake.SetBake(layer.bake);
        return bake;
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
            else effect.SetParameter__Vector4(name, value);
        }
        for (const name of Object.keys(bake.textures)) effect.SetResourceTexture2D(name, bake.textures[name]);
        this.effectOverride = effect;
    }

    /**
     * What graph `Destruct` does for the bake: ends the override effect `SetBake` built, which only this step holds, so
     * its texture parameters and resMan links go with it. `TriStepRenderObject` ends none: Carbon's destructor deletes
     * only the accumulators (TriStepRenderObject.cpp:35-41) and holds the override by reference. This bake ends its owned override in `OnDestruct`.
     * @param {object} [options] The graph's destruct options; unused.
     */
    OnDestruct(options)
    {
        if (this.effectOverride !== null) this.effectOverride.Destruct();
    }

    /**
     * `TriStepRenderObject.Execute` (TriStepRenderObject.cpp:43-72) with its own batch collection: collects the named
     * meshes' batches in bind pose, then draws each enabled batch type under its paired standard rendering mode through
     * the override effect, and empties the accumulators.
     * @adapted collection is ours (`_CollectBatches`), drawing only the named head meshes of `model`, in bind pose;
     *   Carbon calls GetBatchesFromRenderables on `renderable`, which a Tr2SkinnedModel cannot be. The override draws
     *   with its whole program (`RenderBatchesInOrder` with the override), not Carbon's pixel-shader override
     *   (`RenderBatchesWithOverride`), because the bake effect's own vertex stage unwraps the head into UV space.
     * @param {number} realTime Carbon's realTime.
     * @param {number} simTime Carbon's simTime.
     * @param {object} renderContext The render context.
     * @returns {number} A `TriRenderStep.Result`.
     */
    Execute(realTime, simTime, renderContext)
    {
        if (!this.model) return TriRenderStep.Result.RS_OK;

        if (!this._batches) this._batches = new TriRenderBatchMap(TriStepRenderObject.allTypes);
        this._batches.SetTriPoolAllocator(renderContext.GetTriPoolAllocator());

        this._CollectBatches();
        this._batches.Finalize();

        const esm = renderContext.GetEffectStateManager();
        const typeEnabled = this._GetTypeEnabled();
        for (let i = 0; i < TriStepRenderObject.allTypes.length; i++)
        {
            if (!typeEnabled[i]) continue;
            esm.ApplyStandardStates(TriStepRenderObject.renderingModes[i]);
            const batches = this._batches.GetAccumulator(TriStepRenderObject.allTypes[i]);
            if (this.effectOverride) renderContext.RenderBatchesInOrder(batches, undefined, this.effectOverride);
            else renderContext.RenderBatches(batches);
        }

        this._batches.Clear();
        return TriRenderStep.Result.RS_OK;
    }

    /**
     * Collects the model's batches of every type, with only the named meshes displayed and every joint at the
     * identity, then puts each mesh's display back. The per-object data is the interior skinned object's
     * (`Tr2IntSkinnedObject::GetPerObjectDataGpuSkinning`, Tr2IntSkinnedObject.cpp:315-349) with an identity world,
     * mirror and palette and no lights; the model takes it as `Tr2SkinnedObject` hands it (`Tr2SkinnedObject.cpp:592-601`).
     * Ours (both additions): the head is held in bind pose by identity joints, and only the face-skin meshes show.
     * @returns {void}
     */
    _CollectBatches()
    {
        const model = this.model, meshes = model.GetMeshes(), displayed = [];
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

        for (const batchType of TriStepRenderObject.allTypes) model.GetBatches(this._batches.GetAccumulator(batchType), batchType, CjsAvatarTattooBake.identity, data);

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
            for (const batchType of TriStepRenderObject.allTypes)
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
            this._identityPalette = new Float32Array(count * 12); // alloc: grown once to the largest joint drawn, then kept
            for (let i = 0; i < this._identityPalette.length; i += 12) this._identityPalette[i] = this._identityPalette[i + 5] = this._identityPalette[i + 10] = 1;
        }
        return this._identityPalette;
    }

    /** The identity world and mirror of the bind pose. */
    static identity = mat4.create();

}
