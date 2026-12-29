import * as CcpLog from "#logging";

/**
 * @typedef {object} CjsAvatarPlanReads
 * What a slot read from the library: the records it was resolved from and the choices that change what it builds.
 * Two plans build the same slot alike exactly when its reads are equal (`CjsAvatarPlan.readsEqual`). A record is
 * compared by identity, so a library item installed again with `Update*` changes every slot that read it. Values
 * (colours) are not reads: a value edit writes its value and builds nothing.
 * @property {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibPartData} part The part.
 * @property {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibPartTypeData} partType Its part type.
 * @property {string} pattern The pattern it takes; empty for none.
 */

/**
 * @typedef {object} CjsAvatarPlanSlot
 * One slot of the plan: one part worn as one part type, resolved.
 * @property {string} name The part type it fills, which names the slot.
 * @property {string} buildKind The build kind whose Setup builds it.
 * @property {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibPartData} part The part.
 * @property {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibColorSetData|null} colorSet The colour set it takes, or
 *   null for a part that takes none.
 * @property {Array<ArrayLike<number>>} colors The colours of areas 1 to 3 it shows: its own where its part list gives
 *   them, else its colour set's; empty for a part that takes none.
 * @property {CjsAvatarPlanReads} reads What it read.
 */

/**
 * The build plan: an avatar's part list resolved against the library, before any avatar exists. Per slot it holds the
 * resolved part, part type, build kind, colour set and colours, and what the slot read; it answers what a part draws.
 * The factory builds an avatar from a plan and builds the difference between two plans (`CjsAvatarPlan.compare`).
 *
 * A worn part fills the slot named by its part type. A part's dependants (an archetype's nude body carriers) fill the
 * slots of their own part types where no worn part does.
 *
 * Modelled on: EveSOFDNA (trinity/trinity/Eve/SpaceObjectFactory/EveSOFDNA.h:44-182)
 * `Setup(dna, dataMgr)` (:44) resolves the DNA's names into the manager's records and keeps them (:176-182);
 * `IsValid` says whether it found what a build needs (EveSOFDNA.cpp:71-80, 216-332). The per-slot reads are ours
 * (`compare`).
 */
export class CjsAvatarPlan
{

    /**
     * The sex's record, or null when the plan is not set up or the sex is not installed.
     * @type {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibSexData|null}
     */
    sexData = null;

    /**
     * The slots by name, in the order the part list and then the dependants give them.
     * @type {Map<string, CjsAvatarPlanSlot>}
     */
    slots = new Map();

    /**
     * Resolves a part list against the library. A part the library lacks is logged and leaves its slot empty, as an
     * unreadable resource leaves what waits on it to go on without it.
     *
     * Modelled on: EveSOFDNA::Setup (trinity/trinity/Eve/SpaceObjectFactory/EveSOFDNA.cpp:216-332)
     * @param {import("./CjsAvatarPartData.js").CjsAvatarPartData} partData The part list.
     * @param {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibDataMgr} dataMgr The installed library.
     */
    Setup(partData, dataMgr)
    {
        this.slots.clear();
        this.sexData = dataMgr.GetSexData(partData.sex);
        if (this.sexData === null)
        {
            CcpLog.CCP_LOGERR("Couldn't find the requested sex: %s", partData.sex);
            return;
        }

        for (let i = 0; i < partData.parts.length; i++)
        {
            const entry = partData.parts[i];
            this._AddSlot(entry.category, entry.name, entry.colorSet, entry.pattern, entry.colors, dataMgr);
        }

        // Each slot's dependants fill the slots no worn part fills; the slots added here add theirs in turn.
        for (const slot of this.slots.values())
        {
            const dependants = slot.part.dependants;
            for (let i = 0; i < dependants.length; i++)
            {
                const part = this.sexData.parts.get(dependants[i]);
                if (part === undefined)
                {
                    CcpLog.CCP_LOGERR("Couldn't find the dependant part %s of %s", dependants[i], slot.part.name);
                    continue;
                }
                if (!this.slots.has(part.category)) this._AddSlot(part.category, part.name, "", "", [], dataMgr);
            }
        }
    }

    /**
     * @returns {boolean} Whether the plan resolved its sex, and so can be built.
     */
    IsValid()
    {
        return this.sexData !== null;
    }

    /**
     * @param {string} name A part type's name.
     * @returns {CjsAvatarPlanSlot|null} The slot it names, or null when the plan fills none.
     */
    GetSlot(name)
    {
        return this.slots.get(name) ?? null;
    }

    /**
     * Resolves one slot and adds it.
     * @param {string} category The part type.
     * @param {string} name The part's name.
     * @param {string} colorSetName The colour set chosen; empty for the part's first.
     * @param {string} pattern The pattern chosen; empty for none.
     * @param {Array<ArrayLike<number>>} colors Its own colours; empty for the colour set's.
     * @param {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibDataMgr} dataMgr The installed library.
     */
    _AddSlot(category, name, colorSetName, pattern, colors, dataMgr)
    {
        const part = this.sexData.parts.get(name);
        if (part === undefined)
        {
            CcpLog.CCP_LOGERR("Couldn't find the requested part: %s", name);
            return;
        }
        const partType = this.sexData.partTypes.get(category);
        if (partType === undefined)
        {
            CcpLog.CCP_LOGERR("Couldn't find the requested part type: %s", category);
            return;
        }

        const chosen = colorSetName !== "" ? colorSetName : part.colorSets.length > 0 ? part.colorSets[0] : "";
        const colorSet = chosen === "" ? null : dataMgr.GetColorSetData(chosen);
        if (chosen !== "" && colorSet === null) CcpLog.CCP_LOGERR("Couldn't find the requested colour set: %s", chosen);

        this.slots.set(category, {
            name: category,
            buildKind: partType.buildKind,
            part,
            colorSet,
            colors: colors.length > 0 ? colors : colorSet !== null ? colorSet.colors : [],
            reads: { part, partType, pattern }
        });
    }

    /**
     * @param {CjsAvatarPlanReads} a A slot's reads.
     * @param {CjsAvatarPlanReads} b Another's.
     * @returns {boolean} Whether a slot that read `a` builds as one that read `b`.
     */
    static readsEqual(a, b)
    {
        return a.part === b.part && a.partType === b.partType && a.pattern === b.pattern;
    }

    /**
     * The slots whose builds differ between two plans: each slot one plan fills and the other does not, and each slot
     * both fill whose reads differ.
     * Ours: Carbon rebuilds a whole object from its DNA. The register gains the per-slot reads at the switch.
     * @param {CjsAvatarPlan} from The plan built.
     * @param {CjsAvatarPlan} to The plan to build.
     * @returns {string[]} The slot names, those of `to` first in its order, then those only `from` fills.
     */
    static compare(from, to)
    {
        const changed = [];
        for (const [ name, slot ] of to.slots)
        {
            const was = from.slots.get(name);
            if (was === undefined || !CjsAvatarPlan.readsEqual(was.reads, slot.reads)) changed.push(name);
        }
        for (const name of from.slots.keys())
        {
            if (!to.slots.has(name)) changed.push(name);
        }
        return changed;
    }

}
