import { meta } from "#schema";
import { CjsAvatarBuildGarment } from "./CjsAvatarBuildGarment.js";
import { CjsAvatarBuildLayer } from "./CjsAvatarBuildLayer.js";

/**
 * @typedef {import("../CjsAvatarDoll.js").CjsAvatarDoll} CjsAvatarDoll
 * @typedef {import("../CjsAvatarFactory.js").CjsAvatarBuildData} CjsAvatarBuildData
 * @typedef {import("../data/CjsAvatarDataBuildStep.js").CjsAvatarDataBuildStep} CjsAvatarDataBuildStep
 */


/**
 * Build code for hair: a style's meshes, built as a fitted part (`CjsAvatarBuildGarment.setupPart`), with each area
 * placed outside the generic's `hairBindingRegions` hidden, and its head layers. A baked-only style has no mesh. Which
 * part types use it is data: the build order's step names them.
 *
 * Moved from `CjsPaperDollInstance.CreateHair` (`CjsPaperDollInstance.js:1652-1700`) and the region test of
 * `CjsPaperDollHairSource.GetAreaBindings` (`CjsPaperDollHairSource.js:261-263`).
 *
 * Modelled on: EveSOF (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:524-4326)
 * One `Setup*` section, split into its own class (extensions register).
 */
@meta.define("CjsAvatarBuildHair")
export class CjsAvatarBuildHair
{

    /**
     * Builds each of the step's part types the rules wear into its slot, as a fitted part, then hides each of its areas
     * whose atlas region (the catalogue's record of the area) is not one of the generic's `hairBindingRegions`. The
     * composed maps the shown areas take are the compositor's (layer 8d).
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
            if (read === undefined || CjsAvatarBuildGarment.setupPart(data, read, doll) === null || read.model === null) continue;
            for (const { area, record } of read.model.areas) if (!data.generic.hairBindingRegions.includes(record.region)) area.display = false;
        }
    }

    /**
     * Updates the step's part types in a built doll (`CjsAvatarFactory.UpdateSlots`): each style read again is built
     * again (`setup`); each whose item stayed takes its new layers, its meshes staying
     * (`CjsAvatarBuildLayer.updateLayers`).
     * @param {CjsAvatarBuildData} data What the factory read for the update.
     * @param {CjsAvatarDataBuildStep} step The step: its part types.
     * @param {CjsAvatarDoll} doll The doll to update.
     * @returns {void}
     */
    static update(data, step, doll)
    {
        CjsAvatarBuildHair.setup(data, step, doll);
        CjsAvatarBuildLayer.updateLayers(data, step, doll);
    }

}
