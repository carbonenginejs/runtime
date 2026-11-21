import { meta } from "#schema";
import * as CcpLog from "../../../global/logging/ccpLog.js";
import { CjsAvatarDollSlot } from "../CjsAvatarDollSlot.js";
import { CjsAvatarBuildLayer } from "./CjsAvatarBuildLayer.js";

/**
 * @typedef {import("../CjsAvatarDoll.js").CjsAvatarDoll} CjsAvatarDoll
 * @typedef {import("../CjsAvatarFactory.js").CjsAvatarBuildData} CjsAvatarBuildData
 * @typedef {import("../CjsAvatarFactory.js").CjsAvatarBuildPart} CjsAvatarBuildPart
 * @typedef {import("../data/CjsAvatarDataBuildStep.js").CjsAvatarDataBuildStep} CjsAvatarDataBuildStep
 */


/**
 * Build code for parts that ship a mesh fitted to the body or head: the meshed garments and the accessories. Each worn
 * part's meshes join the doll's model, every area taking the foundation's support maps, and its bake layers go into its
 * part type's slot in the handed doll, with resources held by path. A part whose model failed is logged and not drawn.
 * Which part types use it is data: the build order's step names them.
 *
 * Moved from `CjsPaperDollInstance.CreateGarment` and `_CreatePart` (`CjsPaperDollInstance.js:1626-1639, 2069-2169`),
 * its waits gone: the model's meshes are named by path, and resMan loads them.
 *
 * Modelled on: EveSOF (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:524-4326)
 * One `Setup*` section, split into its own class (extensions register).
 */
@meta.define("CjsAvatarBuildGarment")
export class CjsAvatarBuildGarment
{

    /**
     * Builds each of the step's part types the rules wear into its slot (`setupPart`); logs each that failed.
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
            if (read !== undefined) CjsAvatarBuildGarment.setupPart(data, read, doll);
        }
    }

    /**
     * Updates the step's part types in a built doll (`CjsAvatarFactory.UpdateSlots`): each part read again is built
     * again (`setup`), its new slot ending the old one's meshes; each whose item stayed takes its new layers, its meshes
     * staying (`CjsAvatarBuildLayer.updateLayers`).
     * @param {CjsAvatarBuildData} data What the factory read for the update.
     * @param {CjsAvatarDataBuildStep} step The step: its part types.
     * @param {CjsAvatarDoll} doll The doll to update.
     * @returns {void}
     */
    static update(data, step, doll)
    {
        CjsAvatarBuildGarment.setup(data, step, doll);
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

    /**
     * Builds one part into its slot: its meshes shown and joined to the doll's model, each area drawing the generic's
     * `garmentEffects` replacement of the effect file it authors, where it has one (`CjsAvatarBuildLayer.swapEffects`; a
     * garment's own skin piece, as the client's baked characters build it), and taking the support maps
     * a fitted part takes (`supportMaps`) and joining its part type's consumer group (`consumer`, where it names one) or,
     * where the part type routes its areas (`areaConsumers`: hair, the accessories), the group its region and batch type
     * route it to, an area routed to none not drawn (`CjsAvatarBuildLayer.addAreaConsumers`); each area first drawn in the
     * batch type the catalogue gives it (`drawBatchType`, its part type's `areaBatches`; `CjsAvatarBuildLayer.drawAreas`),
     * by which it is routed; and its bake layers. A
     * failed part (its model did not load, or it ships none where its step requires one) is logged and builds nothing:
     * the rules already left it out.
     *
     * Moved from `CjsPaperDollInstance._CreatePart` (`CjsPaperDollInstance.js:2069-2169`).
     * @adapted every area takes the support maps, as Carbon's SOF adds its generic textures to every area it fills
     *   (`EveSOF.cpp:869-878`): today's filter by the shader's reflected resources (`CjsPaperDollInstance.js:2117-2123`)
     *   needs the loaded shader, which the synchronous build does not wait for, and a filter by the effect's own
     *   resources drops the cut mask from a quarter of the shipped garment areas, whose shaders all sample it. The
     *   composed maps bind only where an area has the parameter (`CjsAvatarBuildLayer.bind`).
     * @param {CjsAvatarBuildData} data What the factory read for the build.
     * @param {CjsAvatarBuildPart} read The part.
     * @param {CjsAvatarDoll} doll The doll.
     * @returns {CjsAvatarDollSlot|null} The slot, or null for a failed part.
     */
    static setupPart(data, read, doll)
    {
        if (read.failure !== null)
        {
            CcpLog.CCP_LOGERR("Avatar build: %s's option %s did not build: its model '%s' did not load or does not exist; not drawn",
                read.name, read.partName, read.failure.path);
            return null;
        }

        const slot = new CjsAvatarDollSlot();
        if (read.model !== null)
        {
            CjsAvatarBuildLayer.drawAreas(read.model.areas);
            CjsAvatarBuildLayer.swapEffects(data, slot, CjsAvatarBuildLayer.effectsOf(read.model.meshes), data.generic.garmentEffects);
            CjsAvatarBuildLayer.addModel(data, slot, doll, read.model.meshes, data.supportMaps, read.partType.consumer, true);
            if (read.partType.areaConsumers.length > 0) CjsAvatarBuildLayer.addAreaConsumers(data, read.partType.areaConsumers, read.model.areas);
        }
        slot.AddLayers(read.layers);
        doll.SetSlot(read.name, slot);
        return slot;
    }

}
