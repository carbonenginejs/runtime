import * as CcpLog from "#logging";
import { CjsAvatar } from "../CjsAvatar.js";

/**
 * @typedef {object} CjsAvatarPlanRead
 * One thing a slot read from the library and the part list. Two reads are equal when they name the same records
 * (by identity, so a library item installed again with `Update*` changes every slot that read it) and the same
 * colours (`CjsAvatarPlan.readEqual`).
 * @property {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibPartData} part The part.
 * @property {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibPartTypeData} partType Its part type.
 * @property {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibColorSetData|null} colorSet The colour set read, or null
 *   where the slot does not read one.
 * @property {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibPatternData|null} pattern The pattern it takes, or null
 *   for none.
 * @property {Array<ArrayLike<number>>|null} colors The colours read, or null where the slot does not read them.
 * @property {number|null} weight The part's weight a bake reads; null where the slot does not read it.
 * @property {number|null} strength The archetype's strength the morph reads; null where the slot does not read it.
 * @property {Array<{ name: string, value: number }>|null} sculpt The archetype's sculpt the morph reads; null where
 *   the slot does not read it.
 * @property {number|null} sceneInputs The scene inputs a slot that draws meshes reads (`CjsAvatar.SceneInputs`), as
 *   its areas' effects depend on them; null where the slot does not read them.
 */

/**
 * @typedef {object} CjsAvatarPlanSlot
 * One slot of the plan: a part worn as a part type, or a bake that parts are composited into.
 * @property {string} name The part type it fills, or the bake it is.
 * @property {string} buildKind The build kind whose Setup builds it; `bake` for a bake.
 * @property {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibPartData|null} part The part, or null for a bake.
 * @property {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibColorSetData|null} colorSet The colour set it takes, or
 *   null for a part that takes none, and for a bake.
 * @property {Array<ArrayLike<number>>} colors The colours of areas 1 to 3 it shows: its own where its part list gives
 *   them, else its colour set's; empty for a part that takes none, and for a bake.
 * @property {number} weight Its part's weight (`CjsAvatarPartDataEntry.weight`); 1 for a bake and the morph.
 * @property {number} strength Its part's strength; 1 for a bake and the morph.
 * @property {Array<{ name: string, value: number }>} sculpt Its part's sculpt, copied; empty for a bake and the morph.
 * @property {CjsAvatarPlanRead[]} reads What it read: a part slot, its part; a bake, each part composited into it; the
 *   morph, each part with utility shapes and the archetype.
 * @property {Map<string, number>|null} weights The morph's fitting weights by lower-case morph target name; null for
 *   any slot but the morph.
 */

/**
 * @typedef {{ modifierPath: string, targetName: string, weight: number }} CjsAvatarPlanUtilityShape
 * A utility-shape request or occlusion: its lower-case modifier path, its morph target (the path's last segment) and
 * its weight.
 */

/**
 * The build plan: an avatar's part list resolved against the library, before any avatar exists. Per slot it holds the
 * resolved part, build kind, colour set and colours, and what the slot read; it answers what a part draws. The factory
 * builds an avatar from a plan and builds the difference between two plans (`CjsAvatarPlan.compare`).
 *
 * A worn part fills the slot named by its part type. A part's dependants (an archetype's nude body carriers) fill the
 * slots of their own part types where no worn part does. A part whose part type names a bake is also read by that
 * bake's slot, with its colour set and colours: a colour a bake consumes is a read of the bake, so changing it rebuilds
 * the bake alone. A colour that feeds a shader input is a value: it is in no read, and changing it builds nothing.
 * The morph slot holds the fitting weights: the part list's own utility shapes, then every slot's part's, resolved
 * (`resolveUtilityShapes`); it reads each part with utility shapes and the archetype, so only a part that fits, or a
 * change of weights, rebuilds it. A part list with no archetype has no morph. The scene inputs the holder supplies
 * are a plan input; every slot that draws meshes reads them, so a change of inputs rebuilds those slots alone.
 *
 * Modelled on: EveSOFDNA (trinity/trinity/Eve/SpaceObjectFactory/EveSOFDNA.h:44-182)
 * `Setup(dna, dataMgr)` (:44) resolves the DNA's names into the manager's records and keeps them (:176-182);
 * `IsValid` says whether it found what a build needs (EveSOFDNA.cpp:71-80, 216-332). The per-slot reads are ours
 * (`compare`).
 */
export class CjsAvatarPlan
{

    /** The build kind of a bake's slot. */
    static BAKE = "bake";

    /** The name and build kind of the morph's slot. */
    static MORPH = "morph";

    /**
     * The sex's record, or null when the plan is not set up or the sex is not installed.
     * @type {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibSexData|null}
     */
    sexData = null;

    /**
     * The generic's record the plan was set up against, which every slot's build reads (the factory's area setup and
     * the bakes), or null when the plan is not set up.
     * @type {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibGenericData|null}
     */
    genericData = null;

    /**
     * The scene inputs the plan was set up for (`CjsAvatar.SceneInputs`), which the holder supplies.
     * @type {number}
     */
    sceneInputs = CjsAvatar.SceneInputs.SCENE_INPUTS_INTERIOR;

    /**
     * The slots by name: the part list's, then the dependants', then the bakes in the order their parts name them.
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
     * @param {number} [sceneInputs] The scene inputs the holder supplies (`CjsAvatar.SceneInputs`); the interior's by
     *   default.
     */
    Setup(partData, dataMgr, sceneInputs = CjsAvatar.SceneInputs.SCENE_INPUTS_INTERIOR)
    {
        this.slots.clear();
        this.sceneInputs = sceneInputs;
        this.genericData = dataMgr.GetGenericData();
        this.sexData = dataMgr.GetSexData(partData.sex);
        if (this.sexData === null)
        {
            CcpLog.CCP_LOGERR("Couldn't find the requested sex: %s", partData.sex);
            return;
        }

        for (let i = 0; i < partData.parts.length; i++)
        {
            const entry = partData.parts[i];
            this._AddSlot(entry.category, entry.name, entry, dataMgr);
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
                if (!this.slots.has(part.category)) this._AddSlot(part.category, part.name, null, dataMgr);
            }
        }

        // The fitting: the part list's own utility shapes first, then each slot's part's, its own and its listed
        // dependants', the worn parts' before the carriers'. The morph reads every part with shapes and the archetype,
        // whose target and foundation it bakes onto, so a part list with no archetype has no morph.
        const requests = [], occlusions = [], fitted = [];
        let archetyped = false;
        for (let i = 0; i < partData.utilityShapes.length; i++)
        {
            const entry = partData.utilityShapes[i];
            requests.push({ modifierPath: entry.name, targetName: entry.name.slice(entry.name.lastIndexOf("/") + 1), weight: entry.value });
        }
        for (const slot of this.slots.values())
        {
            const part = slot.part, partType = slot.reads[0].partType;
            if (part.utilityRequests.length + part.utilityOcclusions.length + part.dependantUtilityRequests.length + part.dependantUtilityOcclusions.length === 0 && !partType.archetype) continue;

            for (let i = 0; i < part.utilityRequests.length; i++) requests.push(part.utilityRequests[i]);
            for (let i = 0; i < part.dependantUtilityRequests.length; i++) requests.push(part.dependantUtilityRequests[i]);
            for (let i = 0; i < part.utilityOcclusions.length; i++) occlusions.push(part.utilityOcclusions[i]);
            for (let i = 0; i < part.dependantUtilityOcclusions.length; i++) occlusions.push(part.dependantUtilityOcclusions[i]);
            const archetype = partType.archetype;
            if (archetype) archetyped = true;
            fitted.push({ part, partType, colorSet: null, pattern: null, colors: null, weight: null, strength: archetype ? slot.strength : null, sculpt: archetype ? slot.sculpt : null, sceneInputs: null });
        }

        // Each bake reads the parts composited into it, with the colours it consumes.
        const parts = Array.from(this.slots.values());
        for (let i = 0; i < parts.length; i++)
        {
            const slot = parts[i], read = slot.reads[0];
            if (read.partType.bake === "") continue;

            let bake = this.slots.get(read.partType.bake);
            if (bake === undefined)
            {
                bake = { name: read.partType.bake, buildKind: CjsAvatarPlan.BAKE, part: null, colorSet: null, colors: [], weight: 1, strength: 1, sculpt: [], weights: null, reads: [] };
                this.slots.set(bake.name, bake);
            }
            bake.reads.push({ part: read.part, partType: read.partType, colorSet: slot.colorSet, pattern: read.pattern, colors: slot.colors, weight: slot.weight, strength: null, sculpt: null, sceneInputs: null });
        }

        if (archetyped)
        {
            const weights = new Map(), shapes = CjsAvatarPlan.resolveUtilityShapes(requests, occlusions);
            for (let i = 0; i < shapes.length; i++) weights.set(shapes[i].targetName, shapes[i].weight);
            this.slots.set(CjsAvatarPlan.MORPH, { name: CjsAvatarPlan.MORPH, buildKind: CjsAvatarPlan.MORPH, part: null, colorSet: null, colors: [], weight: 1, strength: 1, sculpt: [], weights, reads: fitted });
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
     * @param {string} name A part type's or a bake's name.
     * @returns {CjsAvatarPlanSlot|null} The slot it names, or null when the plan fills none.
     */
    GetSlot(name)
    {
        return this.slots.get(name) ?? null;
    }

    /**
     * Resolves one part's slot and adds it.
     * @param {string} category The part type.
     * @param {string} name The part's name.
     * @param {import("./CjsAvatarPartDataEntry.js").CjsAvatarPartDataEntry|null} entry Its part list entry: its colour
     *   set, pattern, colours and values; null for a dependant, which takes the part's first colour set and no values.
     * @param {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibDataMgr} dataMgr The installed library.
     */
    _AddSlot(category, name, entry, dataMgr)
    {
        const colorSetName = entry === null ? "" : entry.colorSet, patternName = entry === null ? "" : entry.pattern;
        const colors = entry === null ? [] : entry.colors;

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

        const pattern = patternName === "" ? null : dataMgr.GetPatternData(patternName);
        if (patternName !== "" && pattern === null) CcpLog.CCP_LOGERR("Couldn't find the requested pattern: %s", patternName);

        this.slots.set(category, {
            name: category,
            buildKind: partType.buildKind,
            part,
            colorSet,
            colors: colors.length > 0 ? colors : colorSet !== null ? colorSet.colors : [],
            weight: entry === null ? 1 : entry.weight,
            strength: entry === null ? 1 : entry.strength,
            sculpt: entry === null ? [] : CjsAvatarPlan.sculptOf(entry.sculpt),
            weights: null,
            reads: [ { part, partType, colorSet: null, pattern, colors: null, weight: null, strength: null, sculpt: null, sceneInputs: partType.buildKind === "" ? null : this.sceneInputs } ]
        });
    }

    /**
     * @param {CjsAvatarPlanRead} a A read.
     * @param {CjsAvatarPlanRead} b Another.
     * @returns {boolean} Whether they read the same.
     */
    static readEqual(a, b)
    {
        if (a.part !== b.part || a.partType !== b.partType || a.colorSet !== b.colorSet || a.pattern !== b.pattern) return false;
        if (a.weight !== b.weight || a.strength !== b.strength || a.sceneInputs !== b.sceneInputs) return false;
        if (a.sculpt === null || b.sculpt === null)
        {
            if (a.sculpt !== b.sculpt) return false;
        }
        else
        {
            if (a.sculpt.length !== b.sculpt.length) return false;
            for (let i = 0; i < a.sculpt.length; i++) if (a.sculpt[i].name !== b.sculpt[i].name || a.sculpt[i].value !== b.sculpt[i].value) return false;
        }
        if (a.colors === null || b.colors === null) return a.colors === b.colors;
        if (a.colors.length !== b.colors.length) return false;
        for (let i = 0; i < a.colors.length; i++)
        {
            const x = a.colors[i], y = b.colors[i];
            if (x.length !== y.length) return false;
            for (let j = 0; j < x.length; j++) if (x[j] !== y[j]) return false;
        }
        return true;
    }

    /**
     * @param {Array<{ name: string, value: number }>} sculpt A part list entry's sculpt rows.
     * @returns {Array<{ name: string, value: number }>} A plain copy.
     */
    static sculptOf(sculpt)
    {
        const out = [];
        for (let i = 0; i < sculpt.length; i++) out.push({ name: sculpt[i].name, value: sculpt[i].value });
        return out;
    }

    /**
     * @param {CjsAvatarPlanRead[]} a A slot's reads.
     * @param {CjsAvatarPlanRead[]} b Another's.
     * @returns {boolean} Whether a slot that read `a` builds as one that read `b`.
     */
    static readsEqual(a, b)
    {
        if (a.length !== b.length) return false;
        for (let i = 0; i < a.length; i++) if (!CjsAvatarPlan.readEqual(a[i], b[i])) return false;
        return true;
    }

    /**
     * Applies the utility-shape rule: one morph per path some request names, in first-request order, at the highest
     * weight its requests ask for, less the weight of every occlusion of its path, in order (one that states no weight
     * subtracts 1). The result can be negative or above 1, and a path only occlusions name is not a morph.
     *
     * Moved from `CjsAvatarRules.resolveUtilityShapes` unchanged: the client's paper doll is Python and not in Carbon,
     * and the character-select `blendshapes.yaml` files are its evidence (fitting-oracle.test.js).
     * @adapted the weights add, for "a weighted occlusion sets its weight, an unweighted one removes, differing requests conflict": the client's output adds.
     *   Highest request rather than last is our choice: no client output tells the two apart.
     *   The character-select `blendshapes.yaml` files hold `pinchhipsshape` 0.99 under the drape's `#0.01`,
     *   `tucklowshape` -0.38 for a `###0.62` request the waist tuck occludes, and `pinchtuckshape` -1 for two
     *   requests and two occlusions. No occlusion is protected, and no layer orders two of them.
     * @param {CjsAvatarPlanUtilityShape[]} requests The requests.
     * @param {Array<{ modifierPath: string, weight: number }>} occlusions The occlusions.
     * @returns {CjsAvatarPlanUtilityShape[]} One record per requested path.
     */
    static resolveUtilityShapes(requests, occlusions)
    {
        // Each requested path once, at its highest request.
        const shapes = [], byPath = new Map();
        for (let i = 0; i < requests.length; i++)
        {
            const request = requests[i], shape = byPath.get(request.modifierPath);
            if (shape === undefined)
            {
                const added = { modifierPath: request.modifierPath, targetName: request.targetName, weight: request.weight };
                byPath.set(request.modifierPath, added);
                shapes.push(added);
            }
            else if (request.weight > shape.weight) shape.weight = request.weight;
        }

        // Every occlusion of a requested path subtracts.
        for (let i = 0; i < occlusions.length; i++)
        {
            const shape = byPath.get(occlusions[i].modifierPath);
            if (shape !== undefined) shape.weight -= occlusions[i].weight;
        }
        return shapes;
    }

    /**
     * @param {Map<string, number>|null} a A slot's weights.
     * @param {Map<string, number>|null} b Another's.
     * @returns {boolean} Whether they hold the same weights.
     */
    static weightsEqual(a, b)
    {
        if (a === null || b === null) return a === b;
        if (a.size !== b.size) return false;
        for (const [ name, weight ] of a) if (b.get(name) !== weight) return false;
        return true;
    }

    /**
     * The slots whose builds differ between two plans: each slot one plan fills and the other does not, and each slot
     * both fill whose reads or weights differ; every slot when the plans read different generics, since every slot's
     * build reads it.
     *
     * Ours: Carbon rebuilds a whole object from its DNA. The register gains the per-slot reads at the switch.
     * @param {CjsAvatarPlan} from The plan built.
     * @param {CjsAvatarPlan} to The plan to build.
     * @returns {string[]} The slot names, those of `to` first in its order, then those only `from` fills.
     */
    static compare(from, to)
    {
        const changed = [], all = from.genericData !== to.genericData;
        for (const [ name, slot ] of to.slots)
        {
            const was = from.slots.get(name);
            if (all || was === undefined || !CjsAvatarPlan.readsEqual(was.reads, slot.reads) || !CjsAvatarPlan.weightsEqual(was.weights, slot.weights)) changed.push(name);
        }
        for (const name of from.slots.keys())
        {
            if (!to.slots.has(name)) changed.push(name);
        }
        return changed;
    }

}
