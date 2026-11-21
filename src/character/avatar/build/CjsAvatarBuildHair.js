import { meta } from "#schema";
import { CjsAvatarBuildGarment } from "./CjsAvatarBuildGarment.js";
import { CjsAvatarBuildLayer } from "./CjsAvatarBuildLayer.js";

/**
 * @typedef {import("../CjsAvatarDoll.js").CjsAvatarDoll} CjsAvatarDoll
 * @typedef {import("../CjsAvatarFactory.js").CjsAvatarBuildData} CjsAvatarBuildData
 * @typedef {import("../data/CjsAvatarDataBuildStep.js").CjsAvatarDataBuildStep} CjsAvatarDataBuildStep
 */


/**
 * Build code for hair: a style's meshes, built as a fitted part (`CjsAvatarBuildGarment.setupPart`), each area routed by
 * its region and batch type to the hair maps, the composed head or the scalp, an area of any other region not drawn
 * (the part type's `areaConsumers`); and its layers, the hair region's into the hair maps and the head region's into
 * the head and, alone, the scalp (the generic's output rows). A baked-only style has no mesh. Which part types use it is
 * data: the build order's step names them.
 *
 * Moved from `CjsPaperDollInstance.CreateHair` (`CjsPaperDollInstance.js:1652-1700`) and
 * `CjsPaperDollHairSource.GetAreaBindings` and `DrawMaps` (`CjsPaperDollHairSource.js:261-332`).
 *
 * Modelled on: EveSOF (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:524-4326)
 * One `Setup*` section, split into its own class (extensions register).
 */
@meta.define("CjsAvatarBuildHair")
export class CjsAvatarBuildHair
{

    /**
     * Builds each of the step's part types the rules wear into its slot, as a fitted part
     * (`CjsAvatarBuildGarment.setup`).
     * @param {CjsAvatarBuildData} data What the factory read for the build.
     * @param {CjsAvatarDataBuildStep} step The step: its part types.
     * @param {CjsAvatarDoll} doll The doll to write into.
     * @returns {void}
     */
    static setup(data, step, doll)
    {
        CjsAvatarBuildGarment.setup(data, step, doll);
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

    /**
     * Nothing to do once an update is in (`CjsAvatarDoll.CommitUpdate`): the step's new slots are drawn from then on.
     * @param {CjsAvatarBuildData} data What the factory read for the update.
     * @param {CjsAvatarDataBuildStep} step The step.
     * @param {CjsAvatarDoll} doll The doll.
     * @returns {void}
     */
    static commit(data, step, doll)
    {
    }

    /**
     * The slots the step holds once an update is in, in the order a build joins their meshes: its part types the rules
     * wear, in order. A slot no step names is taken out (`CjsAvatarFactory._TakeOutUnnamed`); the meshes are ordered by
     * these (`CjsAvatarDoll.OrderMeshes`).
     * @param {CjsAvatarBuildData} data What the factory read: the rules.
     * @param {CjsAvatarDataBuildStep} step The step: its part types.
     * @param {CjsAvatarDoll} doll The doll.
     * @returns {string[]}
     */
    static slotNames(data, step, doll)
    {
        return step.partTypes.filter(name => data.rules.parts.includes(name));
    }

}
