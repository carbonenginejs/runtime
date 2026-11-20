import { meta } from "#schema";
import * as CcpLog from "../../../global/logging/ccpLog.js";
import { CjsAvatarDollSlot } from "../CjsAvatarDollSlot.js";
import { CjsAvatarBuildBody } from "./CjsAvatarBuildBody.js";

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

    /** The consumer group (`CjsAvatarDataBinding.consumer`) a dependant's areas join. Code vocabulary, as `CjsAvatarBuildBody.consumers`. */
    static consumer = "meshDependants";

    /**
     * Builds each shown mesh dependant into the slot named by its path: its version's meshes, shown, each area drawing
     * with the generic's `meshDependantEffects` replacement of its effect file where it has one (today's Graphene drape
     * swap, a library default by the plan) and taking each support map a fitted part takes that it authors, joined to
     * the doll's model, its areas joining the dependants' consumer group (`consumer`), which takes the composed body
     * surface. A version whose model did not load is logged and not drawn. Its own composed diffuse
     * (`CjsPaperDollBodyComposer.CreateDependantDiffuse`) is not built yet.
     *
     * Moved from the drape's version load (`CjsPaperDollInstance.js:1257-1315`) and Graphene's effect swap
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

            const slot = new CjsAvatarDollSlot(), effects = CjsAvatarBuildBody.effectsOf(model.meshes);
            for (const effect of effects)
            {
                CjsAvatarBuildDrape.swapEffect(effect, data.generic.meshDependantEffects);
                const maps = {};
                for (const name in data.supportMaps) if (effect.GetResourceByName(name) !== null) maps[name] = data.supportMaps[name];
                slot.SetEffectTextures(effect, maps);
            }
            CjsAvatarBuildBody.addConsumers(data, CjsAvatarBuildDrape.consumer, effects);
            for (const mesh of model.meshes) mesh.display = true;
            doll.AddMeshes(slot, model.meshes);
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
     * Points an effect at the file a replacement row names for its own, by file name without case, in the same folder.
     * @param {import("../../../trinity/shader/Tr2Effect.js").Tr2Effect} effect The effect.
     * @param {import("../../model/source/CjsCharacterDataNamedValue.js").CjsCharacterDataNamedValue[]} replacements
     *   Each authored file name (`name`) and the file drawn in its place (`value`).
     * @returns {void}
     */
    static swapEffect(effect, replacements)
    {
        const path = effect.effectFilePath, folder = path.lastIndexOf("/") + 1, file = path.slice(folder).toLowerCase();
        const replacement = replacements.find(entry => entry.name === file);
        if (replacement !== undefined) effect.SetEffectPathName(path.slice(0, folder) + replacement.value);
    }

}
