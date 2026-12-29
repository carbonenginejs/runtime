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
 * @property {boolean|null} shown Whether the archetype's head shows (`foundationShown`), in the archetype's read; null
 *   in any other.
 */

/**
 * @typedef {object} CjsAvatarPlanSlot
 * One slot of the plan: a part worn as a part type, or a bake that parts are composited into.
 * @property {string} name The part type it fills, or the bake it is.
 * @property {string} buildKind The build kind whose Setup builds it; `bake` for a bake.
 * @property {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibPartData|null} part The part, or null for a bake.
 * @property {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibColorSetData|null} colorSet The colour set it takes, or
 *   null for a part that takes none, and for a bake.
 * @property {Array<ArrayLike<number>>} colors Its own colours of areas 1 to 3, as its part list gives them; empty where it
 *   takes its colour set's (`colorSet`), and for a bake.
 * @property {number} weight Its part's weight (`CjsAvatarPartDataEntry.weight`); 1 for a bake and the morph.
 * @property {number} strength Its part's strength; 1 for a bake and the morph.
 * @property {Array<{ name: string, value: number }>} sculpt Its part's sculpt, copied; empty for a bake and the morph.
 * @property {number} tuck Its part's tuck state (`CjsAvatarPartDataEntry.tuck`), which picks the version of a mesh
 *   dependant it owns; 0 for a dependant's or a carrier's slot, a bake and the morph.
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
 * A worn part fills the slot named by its part type. The rules, as the old paper doll's (`CjsAvatarRules`), then
 * decide what is drawn: worn parts that another occludes are suppressed (`suppress`), their slots fitting but drawing
 * and baking nothing; a garment body piece shows only while a drawn part lists it; a part's dependants (an archetype's
 * nude body carriers) fill the slots of their own part types where no drawn part fills, occludes, copies or replaces
 * them (`carrierShown`, `carrierCopied`, `carrierReplaced`); and the archetype's head shows unless a drawn part
 * occludes it (`foundationShown`); a mesh dependant (the generic's `meshDependants`: the drape, the tuck) is drawn, in
 * the version its owner's state picks, while its owner lists it and it and its diffuse owner are drawn and no drawn
 * part's `meshOccludes` cover it (`meshDependantShown`), as the brow carrier (the archetype's dependant of the generic's `browCarrier` part
 * type) does while a drawn part's part type dresses it (`carrier`). A part whose part type names a bake is also read by that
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

        // The worn parts, the archetype aside, suppress one another where one occludes another; the drawn parts decide
        // which carriers show. Every worn part's measured mesh copies and every garment body piece's count.
        const generic = this.genericData, worn = [], copies = [], pieces = [];
        for (const slot of this.slots.values())
        {
            const partType = slot.reads[0].partType, part = slot.part;
            if (partType.archetype) continue;
            worn.push({ name: slot.name, category: partType.partCategory, path: part.partPath, occludes: part.occludes, dependants: part.modifierDependants, carrier: partType.carrier, meshOccludes: part.meshOccludes });
            for (let i = 0; i < part.meshCopies.length; i++) copies.push({ owner: slot.name, carrier: part.meshCopies[i].carrier, share: part.meshCopies[i].share });
        }
        const suppressed = CjsAvatarPlan.suppress(worn), drawn = worn.filter(item => !suppressed.has(item.name));

        // A garment body piece shows while a drawn part lists it and nothing drawn fills or occludes it.
        for (const part of this.sexData.parts.values())
        {
            if (!generic.bodyCarrierGarmentDependants.includes(part.category)) continue;
            for (let i = 0; i < part.meshCopies.length; i++) copies.push({ owner: part.partPath, carrier: part.meshCopies[i].carrier, share: part.meshCopies[i].share });
            const carrier = { part: part.partPath, category: this.sexData.partTypes.get(part.category).partCategory, path: part.partPath, garment: true };
            if (!CjsAvatarPlan.carrierShown(carrier, drawn)) continue;
            pieces.push(part.partPath);
            if (!this.slots.has(part.category)) this._AddSlot(part.category, part.name, null, dataMgr);
        }

        // Each slot's dependants fill the slots no drawn part fills, occludes, copies or a shown piece replaces; the slots
        // added here add theirs in turn.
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
                if (part.category === generic.browCarrier)
                {
                    // The brow carrier shows while a drawn part dresses it and none occludes it.
                    if (!drawn.some(item => item.carrier) || !CjsAvatarPlan.foundationShown(part.partPath, drawn)) continue;
                }
                else
                {
                    const carrier = { part: part.partPath, category: this.sexData.partTypes.get(part.category).partCategory, path: part.partPath, garment: false };
                    if (!CjsAvatarPlan.carrierShown(carrier, drawn) || CjsAvatarPlan.carrierCopied(carrier, drawn, copies, generic.meshCopyShare)
                        || CjsAvatarPlan.carrierReplaced(carrier, pieces, copies, generic.meshReplaceShare)) continue;
                }
                if (!this.slots.has(part.category)) this._AddSlot(part.category, part.name, null, dataMgr);
            }
            if (slot.reads[0].partType.archetype) slot.reads[0].shown = CjsAvatarPlan.foundationShown(this.sexData.genericHead, drawn);
        }

        // Each mesh dependant drawn takes a slot named by its path, holding the version its owner's state picks.
        for (let i = 0; i < generic.meshDependants.length; i++)
        {
            const entry = generic.meshDependants[i];
            if (!CjsAvatarPlan.meshDependantShown(entry, drawn)) continue;

            const version = entry.state === "" ? 0 : this.slots.get(entry.owner)[entry.state];
            let found = null;
            for (const part of this.sexData.parts.values()) if (part.partPath === entry.path && part.version === version) found = part;
            if (found === null) CcpLog.CCP_LOGERR("Couldn't find version %d of the mesh dependant %s", version, entry.path);
            else this._AddSlot(found.category, found.name, null, dataMgr, entry.path);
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
            fitted.push({ part, partType, colorSet: null, pattern: null, colors: null, weight: null, strength: archetype ? slot.strength : null, sculpt: archetype ? slot.sculpt : null, sceneInputs: null, shown: null });
        }

        // A suppressed part fits, but draws and bakes nothing.
        for (const name of suppressed) this.slots.delete(name);

        // Each bake reads the parts composited into it, with the colours it consumes.
        const parts = Array.from(this.slots.values());
        for (let i = 0; i < parts.length; i++)
        {
            const slot = parts[i], read = slot.reads[0];
            if (read.partType.bake === "") continue;

            let bake = this.slots.get(read.partType.bake);
            if (bake === undefined)
            {
                bake = { name: read.partType.bake, buildKind: CjsAvatarPlan.BAKE, part: null, colorSet: null, colors: [], weight: 1, strength: 1, sculpt: [], tuck: 0, weights: null, reads: [] };
                this.slots.set(bake.name, bake);
            }
            bake.reads.push({ part: read.part, partType: read.partType, colorSet: slot.colorSet, pattern: read.pattern, colors: slot.colors, weight: slot.weight, strength: null, sculpt: null, sceneInputs: null, shown: null });
        }

        if (archetyped)
        {
            const weights = new Map(), shapes = CjsAvatarPlan.resolveUtilityShapes(requests, occlusions);
            for (let i = 0; i < shapes.length; i++) weights.set(shapes[i].targetName, shapes[i].weight);
            this.slots.set(CjsAvatarPlan.MORPH, { name: CjsAvatarPlan.MORPH, buildKind: CjsAvatarPlan.MORPH, part: null, colorSet: null, colors: [], weight: 1, strength: 1, sculpt: [], tuck: 0, weights, reads: fitted });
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
     * @param {string} [slotName] The slot's name; the part type's by default (a mesh dependant's is its path).
     */
    _AddSlot(category, name, entry, dataMgr, slotName = category)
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

        this.slots.set(slotName, {
            name: slotName,
            buildKind: partType.buildKind,
            part,
            colorSet,
            colors,
            weight: entry === null ? 1 : entry.weight,
            strength: entry === null ? 1 : entry.strength,
            sculpt: entry === null ? [] : CjsAvatarPlan.sculptOf(entry.sculpt),
            tuck: entry === null ? 0 : entry.tuck,
            weights: null,
            reads: [ { part, partType, colorSet: null, pattern, colors: null, weight: null, strength: null, sculpt: null, sceneInputs: partType.buildKind === "" ? null : this.sceneInputs, shown: null } ]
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
        if (a.weight !== b.weight || a.strength !== b.strength || a.sceneInputs !== b.sceneInputs || a.shown !== b.shown) return false;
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
     * Whether occlusion targets cover a modifier path: a target names the path itself or a folder above it
     * (`accessories/browbase` covers `accessories/browbase/browbase_01`).
     *
     * Moved from `CjsAvatarRules.occludes` unchanged.
     * @param {string[]} targets Occlusion targets.
     * @param {string} path A modifier path below the paper doll root.
     * @returns {boolean}
     */
    static occludes(targets, path)
    {
        return path !== "" && targets.some(target => target === path || path.startsWith(target + "/"));
    }

    /**
     * Which worn parts are suppressed: the suppression walk (`resolveSuppressions`) over the worn parts, an edge where
     * one's occludes names another's category or path, or a folder above it. Suppression runs from the roots; a cycle
     * stays active. A suppressed part fits, but draws and bakes nothing.
     *
     * Moved from `CjsAvatarRules.suppress` unchanged; the failed parts it took are left out of the plan already.
     * @param {Array<{ name: string, category: string, path: string, occludes: string[] }>} worn The worn parts.
     * @returns {Set<string>} The suppressed parts' names.
     */
    static suppress(worn)
    {
        const edges = new Map();
        for (const target of worn)
        {
            for (const by of worn)
            {
                if (by === target || !CjsAvatarPlan.occludesItem(by, target)) continue;
                if (!edges.has(target)) edges.set(target, []);
                edges.get(target).push({ owner: by });
            }
        }
        const suppressed = new Set();
        for (const item of CjsAvatarPlan.resolveSuppressions(worn, edges).keys()) suppressed.add(item.name);
        return suppressed;
    }

    /**
     * Whether a worn part occludes another: one of its occludes names the other's category, or its path or a folder
     * above.
     *
     * Moved from `CjsAvatarRules._Occludes` unchanged.
     * @param {{ name: string, occludes: string[] }} by The occluding part.
     * @param {{ name: string, category: string, path: string }} target The other part.
     * @returns {boolean}
     */
    static occludesItem(by, target)
    {
        return by.name !== target.name && by.occludes.some(path => path === target.category || CjsAvatarPlan.occludes([ path ], target.path));
    }

    /**
     * Walks the suppression graph: an edge says `owner` suppresses `target`. A part on a cycle stays active. Otherwise
     * suppression runs from the roots (active parts no active part suppresses, outside a shared cycle), so a suppressed
     * part's own edges stop applying: if A suppresses B and B suppresses C, C stays active.
     *
     * Moved from `CjsAvatarRules.resolveSuppressions` unchanged, less the cyclic list nothing reads.
     * @param {object[]} nodes The parts, in order.
     * @param {Map<object, Array<{ owner: object }>>} suppressions Edges by target.
     * @returns {Map<object, Array<{ owner: object }>>} Each suppressed part with the edges that applied, in order.
     */
    static resolveSuppressions(nodes, suppressions)
    {
        const active = new Set(nodes), applied = new Map();
        while (true)
        {
            const roots = [ ...active ].filter(target =>
                !(suppressions.get(target) ?? []).some(value => active.has(value.owner) && !CjsAvatarPlan.shareSuppressionCycle(suppressions, value.owner, target)));
            const next = new Map();
            for (const owner of roots)
            {
                for (const [ target, owners ] of suppressions)
                {
                    if (!active.has(target) || CjsAvatarPlan.shareSuppressionCycle(suppressions, owner, target)) continue;
                    const value = owners.find(candidate => candidate.owner === owner);
                    if (value === undefined) continue;
                    if (!next.has(target)) next.set(target, []);
                    next.get(target).push(value);
                }
            }
            if (next.size === 0) break;
            for (const [ target, owners ] of next)
            {
                active.delete(target);
                applied.set(target, owners);
            }
        }
        return applied;
    }

    /**
     * Whether the suppression graph holds a path from `owner` to `target`.
     *
     * Moved from `CjsAvatarRules`'s `HasSuppressionPath` unchanged.
     * @param {Map<object, Array<{ owner: object }>>} suppressions Edges by target.
     * @param {object} owner The start.
     * @param {object} target The end.
     * @param {Set<object>} [visited] The nodes walked.
     * @returns {boolean}
     */
    static hasSuppressionPath(suppressions, owner, target, visited = new Set())
    {
        if (visited.has(owner)) return false;
        visited.add(owner);
        for (const [ candidate, owners ] of suppressions)
        {
            if (!owners.some(value => value.owner === owner)) continue;
            if (candidate === target || CjsAvatarPlan.hasSuppressionPath(suppressions, candidate, target, visited)) return true;
        }
        return false;
    }

    /**
     * Whether two parts lie on one suppression cycle.
     *
     * Moved from `CjsAvatarRules`'s `ShareSuppressionCycle` unchanged.
     * @param {Map<object, Array<{ owner: object }>>} suppressions Edges by target.
     * @param {object} left One part.
     * @param {object} right The other.
     * @returns {boolean}
     */
    static shareSuppressionCycle(suppressions, left, right)
    {
        return CjsAvatarPlan.hasSuppressionPath(suppressions, left, right) && CjsAvatarPlan.hasSuppressionPath(suppressions, right, left);
    }

    /**
     * Whether a body carrier is shown: not while a drawn part fills its category or occludes its category or path; and
     * a garment's own body piece only while a drawn part names it among its dependants.
     *
     * Moved from `CjsAvatarRules.carrierShown` unchanged.
     * @param {{ part: string, category: string, path: string, garment: boolean }} carrier The carrier.
     * @param {Array<{ category: string, occludes: string[], dependants: string[] }>} drawn The drawn parts.
     * @returns {boolean}
     */
    static carrierShown(carrier, drawn)
    {
        if (carrier.garment && !drawn.some(item => item.dependants.includes(carrier.part))) return false;
        return !drawn.some(item => item.category === carrier.category
            || item.occludes.some(target => target === carrier.category || CjsAvatarPlan.occludes([ target ], carrier.path)));
    }

    /**
     * Whether a nude body carrier is replaced by a drawn part that carries its own copy of the carrier's mesh, at least
     * the generic's `meshCopyShare` of its bind-pose vertices. A garment's own body piece is never replaced.
     *
     * Moved from `CjsAvatarRules.carrierCopied` unchanged: its 24 clothed character-select bakes draw no `legs_nude`
     * under any trousers.
     * @param {{ path: string, garment: boolean }} carrier The carrier.
     * @param {Array<{ name: string }>} drawn The drawn parts.
     * @param {Array<{ owner: string, carrier: string, share: number }>} copies The measured copies.
     * @param {number} share The generic's `meshCopyShare`.
     * @returns {boolean}
     */
    static carrierCopied(carrier, drawn, copies, share)
    {
        if (carrier.garment) return false;
        return copies.some(copy => copy.carrier === carrier.path && copy.share >= share && drawn.some(item => item.name === copy.owner));
    }

    /**
     * Whether a nude body carrier is replaced whole by a shown garment body piece, at least the generic's
     * `meshReplaceShare` of its bind-pose vertices on it (the female collar's `Torso4Shape` is `torso_nude`'s).
     *
     * Moved from `CjsAvatarRules.carrierReplaced` unchanged.
     * @param {{ path: string, garment: boolean }} carrier The carrier.
     * @param {string[]} pieces The shown body pieces' paths.
     * @param {Array<{ owner: string, carrier: string, share: number }>} copies The measured copies; a piece's owner is
     *   its path.
     * @param {number} share The generic's `meshReplaceShare`.
     * @returns {boolean}
     */
    static carrierReplaced(carrier, pieces, copies, share)
    {
        if (carrier.garment) return false;
        return copies.some(copy => copy.carrier === carrier.path && copy.share >= share && pieces.includes(copy.owner));
    }

    /**
     * Whether a mesh dependant is drawn: its owner is drawn and lists it among its dependants, its diffuse owner (the
     * owner where it names none) is drawn, and no drawn part's own occludes with its dependants' own folders'
     * (`meshOccludes`) cover it.
     *
     * Moved from `CjsAvatarRules.meshDependantStates` and `dependantMeshShown` unchanged: a drawn part is worn with an
     * option and not suppressed.
     * @param {{ path: string, owner: string, diffuseOwner: string }} entry The generic's mesh dependant.
     * @param {Array<{ name: string, dependants: string[], meshOccludes: string[] }>} drawn The drawn parts.
     * @returns {boolean}
     */
    static meshDependantShown(entry, drawn)
    {
        const owner = drawn.find(item => item.name === entry.owner), diffuseOwner = entry.diffuseOwner || entry.owner;
        return owner !== undefined && owner.dependants.includes(entry.path) && drawn.some(item => item.name === diffuseOwner)
            && !drawn.some(item => CjsAvatarPlan.occludes(item.meshOccludes, entry.path));
    }

    /**
     * Whether one of the foundation's own models shows: no drawn part occludes its folder or a folder above it
     * (`outer/vanguardf01` occludes `head`, so its hood's face piece replaces the generic head).
     *
     * Moved from `CjsAvatarRules.foundationShown` unchanged.
     * @param {string} path The model's folder below the sex root; "" is never occluded.
     * @param {Array<{ occludes: string[] }>} drawn The drawn parts.
     * @returns {boolean}
     */
    static foundationShown(path, drawn)
    {
        return !drawn.some(item => CjsAvatarPlan.occludes(item.occludes, path));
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
