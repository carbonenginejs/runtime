import { meta } from "#schema";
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
 * their textures held by path; once every step has run, `compose` hands every slot's layers to the compositor. Which
 * part types use it is data: the build order's step names them.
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
     * Hands the doll's bake layers to the compositor (`CjsAvatarCompositor.compose`): the archetype slot's base layers
     * first, then each slot's in the generic's `bakeOrder`; a tattoo bake draws the sex's `headSkinMeshes`.
     *
     * Ours: today's composition order (`CjsPaperDollComposition`, bases then parts by rank), read from the slots.
     * @param {CjsAvatarBuildData} data What the factory read for the build.
     * @param {CjsAvatarDoll} doll The doll, its slots built.
     * @returns {void}
     */
    static compose(data, doll)
    {
        const bases = doll.GetSlot(data.archetype), layers = bases === null ? [] : Array.from(bases.layers);
        for (const name of data.generic.bakeOrder)
        {
            const slot = doll.GetSlot(name);
            if (slot !== null) for (const layer of slot.layers) layers.push(layer);
        }
        CjsAvatarCompositor.compose(doll, data.generic, layers, data.sex.headSkinMeshes.map(entry => entry.str));
    }

}
