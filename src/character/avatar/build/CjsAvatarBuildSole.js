import { meta } from "#schema";

/**
 * @typedef {import("../CjsAvatarDoll.js").CjsAvatarDoll} CjsAvatarDoll
 * @typedef {import("../CjsAvatarFactory.js").CjsAvatarBuildData} CjsAvatarBuildData
 * @typedef {import("../data/CjsAvatarDataBuildStep.js").CjsAvatarDataBuildStep} CjsAvatarDataBuildStep
 */

/**
 * Build code for the sole: how far the worn shoes lift the body and how far their heel tips the foot, from the
 * generic's `feetSoles` row for the worn item (named `<part type>/<item folder>`, every variation of the item alike), written into the handed doll
 * (`CjsAvatarDoll.soleLift`, `solePitch`, `soleType`) with the generic's `soleBones`; flat (0, 0) when no worn item has a row. The avatar turns them
 * into its updater's bone offsets (`CjsAvatar._ApplySole`). It names no part type and holds no slot.
 *
 * Modelled on: EveSOF (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:524-4326)
 * One `Setup*` section, split into its own class. The offsets themselves are Carbon's
 * `GrannyBoneOffset` on `Tr2GrannyAnimation.m_boneOffset` (Tr2GrannyAnimation.h:194).
 */
@meta.define("CjsAvatarBuildSole")
export class CjsAvatarBuildSole
{

    /**
     * Writes the worn feet item's sole into the doll (`getSole`).
     * @param {CjsAvatarBuildData} data What the factory read for the build.
     * @param {CjsAvatarDataBuildStep} step The step.
     * @param {CjsAvatarDoll} doll The doll to write into.
     * @returns {void}
     */
    static setup(data, step, doll)
    {
        CjsAvatarBuildSole.write(data, doll);
    }

    /**
     * Nothing while an update builds: the sole changes with the update, when it is put in (`commit`).
     * @param {CjsAvatarBuildData} data What the factory read for the update.
     * @param {CjsAvatarDataBuildStep} step The step.
     * @param {CjsAvatarDoll} doll The doll to update.
     * @returns {void}
     */
    static update(data, step, doll)
    {
    }

    /**
     * Writes the sole once an update is in (`CjsAvatarDoll.CommitUpdate`) when a part type a row names was read again,
     * or the part type the doll's sole came from is worn no more; otherwise the doll keeps its sole, as its shoes stayed.
     * @param {CjsAvatarBuildData} data What the factory read for the update.
     * @param {CjsAvatarDataBuildStep} step The step.
     * @param {CjsAvatarDoll} doll The doll, its update in.
     * @returns {void}
     */
    static commit(data, step, doll)
    {
        const rows = data.generic.feetSoles;
        let reread = doll.soleType !== "" && !data.rules.parts.includes(doll.soleType);
        for (let i = 0; i < rows.length && !reread; i++) reread = data.parts.has(rows[i].name.slice(0, rows[i].name.indexOf("/")));
        if (reread) CjsAvatarBuildSole.write(data, doll);
    }

    /**
     * The step holds no slot.
     * @param {CjsAvatarBuildData} data What the factory read.
     * @param {CjsAvatarDataBuildStep} step The step.
     * @param {CjsAvatarDoll} doll The doll.
     * @returns {string[]}
     */
    static slotNames(data, step, doll)
    {
        return [];
    }

    /**
     * Writes into the doll the sole of the first row whose part type is worn with its item, or a flat one.
     * @param {CjsAvatarBuildData} data What the factory read.
     * @param {CjsAvatarDoll} doll The doll.
     * @returns {void}
     */
    static write(data, doll)
    {
        const rows = data.generic.feetSoles;
        doll.soleBones = data.generic.soleBones;
        doll.soleLift = 0;
        doll.solePitch = 0;
        doll.soleType = "";
        for (let i = 0; i < rows.length; i++)
        {
            const slash = rows[i].name.indexOf("/"), type = rows[i].name.slice(0, slash), part = data.parts.get(type);
            if (part === undefined || part.failure !== null || !data.rules.parts.includes(type)) continue;
            if (part.option.slice(part.option.lastIndexOf("/") + 1) !== rows[i].name.slice(slash + 1)) continue;
            doll.soleLift = rows[i].value[0];
            doll.solePitch = rows[i].value[1];
            doll.soleType = type;
            return;
        }
    }
}
