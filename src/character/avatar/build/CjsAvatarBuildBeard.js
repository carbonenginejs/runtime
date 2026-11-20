import { meta } from "#schema";
import { TriBatchType } from "#consts/graphics";
import { normalizeResPath } from "#utils/path";
import * as CcpLog from "../../../global/logging/ccpLog.js";
import { Tr2MeshArea } from "../../../trinity/core/mesh/Tr2MeshArea.js";
import { CjsAvatarDollSlot } from "../CjsAvatarDollSlot.js";
import { CjsAvatarSources } from "../compose/CjsAvatarSources.js";
import { CjsAvatarBuildLayer } from "./CjsAvatarBuildLayer.js";

/**
 * @typedef {import("../CjsAvatarDoll.js").CjsAvatarDoll} CjsAvatarDoll
 * @typedef {import("../CjsAvatarFactory.js").CjsAvatarBuildData} CjsAvatarBuildData
 * @typedef {import("../CjsAvatarFactory.js").CjsAvatarBuildPart} CjsAvatarBuildPart
 * @typedef {import("../data/CjsAvatarDataBuildStep.js").CjsAvatarDataBuildStep} CjsAvatarDataBuildStep
 */


/**
 * Build code for beards: a style's head layers and, where it ships a fur effect, its fur shells on the face. Which part
 * types use it is data: the build order's step names them.
 *
 * Moved from `CjsPaperDollInstance.CreateBeardAttachment` (`CjsPaperDollInstance.js:996-1137`) and
 * `CjsPaperDollBeardSource.PrepareEffect` (`CjsPaperDollBeardSource.js:85-102`), their waits and rollback gone.
 *
 * Modelled on: EveSOF (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:524-4326)
 * One `Setup*` section, split into its own class (extensions register).
 */
@meta.define("CjsAvatarBuildBeard")
export class CjsAvatarBuildBeard
{

    /**
     * Builds each of the step's part types the rules wear into its slot: its bake layers and its fur (`setupFur`). A
     * failed part (its fur effect did not load) is logged and builds nothing.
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
            if (read.failure !== null)
            {
                CcpLog.CCP_LOGERR("Avatar build: %s's option %s did not build: its effect '%s' did not load; not drawn", read.name, read.partName, read.failure.path);
                continue;
            }

            const slot = new CjsAvatarDollSlot();
            if (read.effect !== null) CjsAvatarBuildBeard.setupFur(data, read, slot);
            slot.AddLayers(CjsAvatarSources.getLayers(read.part, read.partType, read.source));
            doll.SetSlot(name, slot);
        }
    }

    /**
     * Updates the step's part types in a built doll (`CjsAvatarFactory.UpdateSlots`): each style read again is built
     * again (`setup`), on the doll's head meshes, its new slot ending the old one's shells; each whose item stayed takes
     * its new layers, its shells staying (`CjsAvatarBuildLayer.updateLayers`).
     * @param {CjsAvatarBuildData} data What the factory read for the update: the doll's head meshes among it.
     * @param {CjsAvatarDataBuildStep} step The step: its part types.
     * @param {CjsAvatarDoll} doll The doll to update.
     * @returns {void}
     */
    static update(data, step, doll)
    {
        CjsAvatarBuildBeard.setup(data, step, doll);
        CjsAvatarBuildLayer.updateLayers(data, step, doll);
    }

    /**
     * Adds a style's fur shells to the generic head's skin meshes (the sex's `headSkinMeshes`): for each area of the
     * generic's `beardSourceBatches` lists of each, taken before any shell is added, one new area of the fur effect's
     * batch (`beardEffectBatch`) over the same index range, named the generic's `beardAreaName`, shown. An effect whose
     * shader path, normalised as Carbon normalises a res path (`normalizeResPath`), is not the generic's
     * `beardEffectShader` is logged and adds none. The shells and the effect are kept in the slot's `built`, and the
     * effect joins the part type's consumer group (`consumer`), which the binding table gives the composed fur length
     * (an output row drawn from the style's own head diffuse; today's `CjsPaperDollBeardSource.PrepareEffect` and
     * `DrawLength`, `CjsPaperDollBeardSource.js:62-73, 100`).
     * @param {CjsAvatarBuildData} data What the factory read for the build.
     * @param {CjsAvatarBuildPart} read The style.
     * @param {CjsAvatarDollSlot} slot Its slot.
     * @returns {void}
     */
    static setupFur(data, read, slot)
    {
        const { generic, sex } = data, effect = read.effect;
        if (normalizeResPath(effect.effectFilePath) !== generic.beardEffectShader)
        {
            CcpLog.CCP_LOGERR("Avatar build: %s's fur effect %s is not a fur shader; no fur drawn", read.partName, effect.effectFilePath);
            return;
        }
        if (data.body.head.model === null) return;

        // The ranges first: a shell never becomes a source range.
        const ranges = [];
        for (const mesh of data.body.head.model.meshes)
        {
            if (!sex.headSkinMeshes.some(entry => entry.str === mesh.name)) continue;
            for (const batch of generic.beardSourceBatches)
            {
                for (const area of mesh.GetAreas(TriBatchType[batch])) ranges.push({ mesh, index: area.index, count: area.count });
            }
        }

        const batchType = TriBatchType[generic.beardEffectBatch];
        for (const { mesh, index, count } of ranges)
        {
            const area = new Tr2MeshArea();
            area.name = generic.beardAreaName;
            area.index = index;
            area.count = count;
            area.effect = effect;
            area.display = true;
            mesh.AddArea(batchType, area);
            slot.built.push(area);
        }
        slot.built.push(effect);
        CjsAvatarBuildLayer.addConsumers(data, read.partType.consumer, [ effect ]);
    }

}
