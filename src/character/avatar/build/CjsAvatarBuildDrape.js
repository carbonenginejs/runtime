import { meta } from "#schema";
import { normalizeResPath } from "#utils/path";
import * as CcpLog from "../../../global/logging/ccpLog.js";
import { CjsAvatarDollSlot } from "../CjsAvatarDollSlot.js";
import { CjsAvatarBuildLayer } from "./CjsAvatarBuildLayer.js";

/**
 * @typedef {import("../CjsAvatarDoll.js").CjsAvatarDoll} CjsAvatarDoll
 * @typedef {import("../CjsAvatarFactory.js").CjsAvatarBuildData} CjsAvatarBuildData
 * @typedef {import("../data/CjsAvatarDataBuildStep.js").CjsAvatarDataBuildStep} CjsAvatarDataBuildStep
 */


/**
 * Build code for mesh dependants: the meshes a worn part brings that are not a part of their own, such as a top's
 * drape and its tuck versions. Each shown one's version joins the doll's model in a slot named by its path. No part
 * type uses it: its build order step names the generic's `meshDependants`.
 *
 * Moved from `CjsPaperDollInstance.CreateDrapeAttachment` (`CjsPaperDollInstance.js:1148-1440`), its lazy versions,
 * waits and retirement gone: the doll is one look, so only the shown version is built.
 *
 * Modelled on: EveSOF (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:524-4326)
 * One `Setup*` section, split into its own class (extensions register).
 */
@meta.define("CjsAvatarBuildDrape")
export class CjsAvatarBuildDrape
{

    /**
     * Builds each shown mesh dependant into the slot named by its path: its version's meshes, shown, each area drawing
     * with the generic's `meshDependantEffects` replacement of its effect file where it has one (today's Graphene drape
     * swap, a library default by the plan; Graphene's swap reaches a drape whose garment is worn later too, its update
     * applying it to each model loaded since, `TrinityCharacter.js:1129-1130`) and taking every support map a fitted part
     * takes, as a garment's do (`CjsAvatarBuildGarment.setupPart`), joined to the doll's model
     * (`CjsAvatarBuildLayer.addModel`), its areas joining the consumer group named by the dependant's path, which the
     * binding table gives the composed body surface and the dependant's own diffuse (an output row drawn from its
     * diffuse owner's diffuse). A version whose model did not load is logged and not drawn.
     *
     * Moved from the drape's version load (`CjsPaperDollInstance.js:1257-1315`), its diffuse binding
     * (`CjsPaperDollInstance.js:1163-1166, 1301`; Graphene `bodyComposition.js:78-81`) and Graphene's effect swap
     * (`TrinityCharacter.js:566-584`).
     * @param {CjsAvatarBuildData} data What the factory read for the build.
     * @param {CjsAvatarDataBuildStep} step The step.
     * @param {CjsAvatarDoll} doll The doll to write into.
     * @returns {void}
     */
    static setup(data, step, doll)
    {
        for (const { entry, shown, path, model } of data.dependants)
        {
            if (!shown) continue;
            if (model === null)
            {
                CcpLog.CCP_LOGERR("Avatar build: mesh dependant %s's model %s did not load; not drawn", entry.path, path);
                continue;
            }

            const slot = new CjsAvatarDollSlot();
            for (const effect of CjsAvatarBuildLayer.effectsOf(model.meshes)) CjsAvatarBuildDrape.swapEffect(effect, data.generic.meshDependantEffects);
            CjsAvatarBuildLayer.addModel(data, slot, doll, model.meshes, data.supportMaps, entry.path, true);
            doll.SetSlot(entry.path, slot);
        }
    }

    /**
     * Updates the mesh dependants in a built doll (`CjsAvatarFactory.UpdateSlots`): the factory reads only the dependants
     * whose shown state or version changed, and takes out the slot of each one hidden; each shown one is built again
     * (`setup`), its new slot ending the old version's meshes.
     * @param {CjsAvatarBuildData} data What the factory read for the update: the changed dependants.
     * @param {CjsAvatarDataBuildStep} step The step.
     * @param {CjsAvatarDoll} doll The doll to update.
     * @returns {void}
     */
    static update(data, step, doll)
    {
        CjsAvatarBuildDrape.setup(data, step, doll);
    }

    /**
     * Points an effect at the file a replacement row names for its path, compared in the catalogue's form: as Carbon
     * normalises a res path (`normalizeResPath`), as the rows are authored.
     * @param {import("../../../trinity/shader/Tr2Effect.js").Tr2Effect} effect The effect.
     * @param {import("../../model/source/CjsCharacterDataNamedValue.js").CjsCharacterDataNamedValue[]} replacements
     *   Each authored effect path, normalised (`name`), and the path drawn in its place (`value`).
     * @returns {void}
     */
    static swapEffect(effect, replacements)
    {
        const path = normalizeResPath(effect.effectFilePath), replacement = replacements.find(entry => entry.name === path);
        if (replacement !== undefined) effect.SetEffectPathName(replacement.value);
    }

}
