import { meta } from "#schema";
import { CjsGraph } from "../../../global/graph/CjsGraph.js";
import { TriTextureParameter } from "../../../trinity/shader/parameter/TriTextureParameter.js";
import { CjsAvatarDollSlot } from "../CjsAvatarDollSlot.js";
import { CjsAvatarSources } from "../compose/CjsAvatarSources.js";
import { CjsAvatarCompositor } from "../compose/CjsAvatarCompositor.js";

/**
 * @typedef {import("../CjsAvatarDoll.js").CjsAvatarDoll} CjsAvatarDoll
 * @typedef {import("../CjsAvatarFactory.js").CjsAvatarBuildData} CjsAvatarBuildData
 * @typedef {import("../data/CjsAvatarDataBuildStep.js").CjsAvatarDataBuildStep} CjsAvatarDataBuildStep
 */


/**
 * Build code for parts that only bake: makeup, skin, eyes, decals, tattoos and the garments drawn into the body's
 * maps. Each worn part's bake layers (`CjsAvatarSources.getLayers`) go into its part type's slot in the handed doll,
 * their textures held by path; once every step has run, `compose` hands every slot's layers to the compositor and
 * `bind` binds the composed outputs to the areas that sample them. Which part types use it is data: the build order's
 * step names them.
 *
 * Moved from today's sources' wiring (Graphene `TrinityCharacter.js:1520-1573`), whose sources are
 * `CjsAvatarSources` since layer 6.
 *
 * Modelled on: EveSOF (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:524-4326)
 * One `Setup*` section, split into its own class (extensions register).
 */
@meta.define("CjsAvatarBuildLayer")
export class CjsAvatarBuildLayer
{

    /**
     * Builds each of the step's part types the rules wear into its slot: the part's bake layers, each texture they read
     * held by path.
     * @param {CjsAvatarBuildData} data What the factory read for the build.
     * @param {CjsAvatarDataBuildStep} step The step: its part types.
     * @param {CjsAvatarDoll} doll The doll to write into.
     * @returns {void}
     */
    static setup(data, step, doll)
    {
        for (const name of step.partTypes)
        {
            const read = data.parts.get(name);
            if (read === undefined) continue;

            const slot = new CjsAvatarDollSlot();
            slot.AddLayers(CjsAvatarSources.getLayers(read.part, read.partType, read.source));
            doll.SetSlot(name, slot);
        }
    }

    /**
     * Updates the step's part types in a built doll, the avatar factory's update having read what changed
     * (`CjsAvatarFactory.UpdateSlots`): each part read again is built again (`setup`), and each whose item stayed takes
     * its new layers in its slot (`updateLayers`).
     * @param {CjsAvatarBuildData} data What the factory read for the update.
     * @param {CjsAvatarDataBuildStep} step The step: its part types.
     * @param {CjsAvatarDoll} doll The doll to update.
     * @returns {void}
     */
    static update(data, step, doll)
    {
        CjsAvatarBuildLayer.setup(data, step, doll);
        CjsAvatarBuildLayer.updateLayers(data, step, doll);
    }

    /**
     * Gives each of the step's part types whose item stayed (the factory's `layered` reads: a colour, palette or weight
     * edit) its new bake layers, in the slot it has, so what the slot built stays (`CjsAvatarDoll.SetSlotLayers`).
     * Shared by every build class whose parts compose layers.
     * @param {CjsAvatarBuildData} data What the factory read for the update: its `layered` reads.
     * @param {CjsAvatarDataBuildStep} step The step: its part types.
     * @param {CjsAvatarDoll} doll The doll to update.
     * @returns {void}
     */
    static updateLayers(data, step, doll)
    {
        for (const name of step.partTypes)
        {
            const read = data.layered.get(name);
            if (read !== undefined) doll.SetSlotLayers(name, CjsAvatarSources.getLayers(read.part, read.partType, read.source));
        }
    }

    /**
     * Hands the doll's bake layers to the compositor (`CjsAvatarCompositor.compose`): the archetype slot's base layers
     * first, then each slot's in the generic's `bakeOrder`, then the layers of each output whose base is a part type
     * (`CjsAvatarSources.getPartBaseLayers`, the brow), which go into a slot named by that output (output names are not
     * part type names), so the doll holds every layer it composes in a slot; a tattoo bake draws the sex's
     * `headSkinMeshes`. An output's slot the doll already holds takes the new layers (`SetSlotLayers`); one whose output
     * has none now is taken out. The compositor composes only the outputs whose layers changed.
     *
     * Ours: today's composition order (`CjsPaperDollComposition`, bases then parts by rank), read from the slots.
     * @param {CjsAvatarBuildData} data What the factory read for the build.
     * @param {CjsAvatarDoll} doll The doll, its slots built.
     * @returns {void}
     */
    static compose(data, doll)
    {
        const bases = doll.GetSlot(data.archetype), layers = bases === null ? [] : Array.from(bases.layers), parts = [];
        for (const name of data.generic.bakeOrder)
        {
            const slot = doll.GetSlot(name);
            if (slot === null) continue;
            for (const layer of slot.layers) layers.push(layer);
            parts.push({ name, layers: slot.layers });
        }
        const following = new Map();
        for (const layer of CjsAvatarSources.getPartBaseLayers(data.generic.targetOrder, parts))
        {
            if (!following.has(layer.output)) following.set(layer.output, []);
            following.get(layer.output).push(layer);
            layers.push(layer);
        }
        for (const target of data.generic.targetOrder)
        {
            for (const { name } of target.outputs) if (!following.has(name) && doll.GetSlot(name) !== null) doll.RemoveSlot(name);
        }
        for (const [ name, drawn ] of following)
        {
            if (doll.GetSlot(name) !== null) doll.SetSlotLayers(name, drawn);
            else
            {
                const slot = new CjsAvatarDollSlot();
                slot.AddLayers(drawn);
                doll.SetSlot(name, slot);
            }
        }
        CjsAvatarCompositor.compose(doll, data.generic, layers, data.sex.headSkinMeshes.map(entry => entry.str));
    }

    /**
     * Binds the composed outputs to the built areas that sample them, by the generic's binding table
     * (`outputBindings`): each row's output to its parameter on every effect of its consumer group that has the
     * parameter (`TriTextureParameter::SetResource`, `TriTextureParameter.cpp:247-269`). Then every other texture a
     * consumer samples through one of the generic's `materialMaps` is handed to the doll to be sampled as full colour
     * (`CjsAvatarDoll.SetMaterialExpansion`). The outputs and the full-colour copies are kept across compositions, so
     * each area binds once: an update binds only the areas it built, its consumer groups holding only theirs.
     *
     * Ours: today's consumer lists, each handed to its composer in code and bound after each draw (Graphene
     * `TrinityCharacter.js:1474-1517, 1548-1600, 1659`; `CjsPaperDollSkinComposer.js:120`,
     * `CjsPaperDollSurfaceComposer.js:81`, `CjsPaperDollEyesComposer.js:95`), and the compact specular expansion over the
     * body's and head's areas (`TrinityCharacter.js:1508-1514`), now data.
     * @adapted the outputs bind when the doll is built, before they are first composed, so an area samples its output's
     *   cleared target until the output composes; today's composers bind each output after its draw.
     * @param {CjsAvatarBuildData} data What the factory read for the build: its consumer groups.
     * @param {CjsAvatarDoll} doll The doll, composed.
     * @returns {void}
     */
    static bind(data, doll)
    {
        const { generic } = data, bound = new Set();
        for (const row of generic.outputBindings)
        {
            const effects = data.consumers.get(row.consumer);
            if (effects === undefined) continue;
            const texture = doll.GetTarget(row.output);
            for (const effect of effects)
            {
                const parameter = CjsGraph.cast(effect.GetResourceByName(row.parameter), TriTextureParameter);
                if (parameter === null) continue;
                parameter.SetResource(texture);
                bound.add(parameter);
            }
        }

        for (const effects of data.consumers.values())
        {
            for (const effect of effects)
            {
                for (const name of generic.materialMaps)
                {
                    const parameter = CjsGraph.cast(effect.GetResourceByName(name), TriTextureParameter);
                    if (parameter !== null && !bound.has(parameter) && parameter.resourcePath !== "") doll.SetMaterialExpansion(parameter.resourcePath, parameter, generic);
                }
            }
        }
    }

}
