import { meta } from "#schema";
import * as CcpLog from "../../global/logging/ccpLog.js";

/**
 * @typedef {import("./CjsAvatarDefinition.js").CjsAvatarDefinition} CjsAvatarDefinition
 * @typedef {import("./CjsAvatarPart.js").CjsAvatarPart} CjsAvatarPart
 * @typedef {import("./data/CjsAvatarDataGeneric.js").CjsAvatarDataGeneric} CjsAvatarDataGeneric
 * @typedef {import("./data/CjsAvatarDataPartType.js").CjsAvatarDataPartType} CjsAvatarDataPartType
 * @typedef {import("../model/catalog/CjsCharacterPart.js").CjsCharacterPart} CjsCharacterPart
 * @typedef {import("../model/source/CjsCharacterType.js").CjsCharacterType} CjsCharacterType
 */

/**
 * What the avatar factory read from the catalogue for one definition, for `CjsAvatarRules.apply`: copies, each the
 * rules' own.
 * @typedef {Object} CjsAvatarRulesData
 * @property {CjsAvatarDataGeneric} generic The facts that span part types: the sexes, bake order, exclusive groups,
 *   mesh dependants and body carriers.
 * @property {Map<string, CjsAvatarDataPartType>} partTypes Every part type's rules, by name, in the catalogue's order.
 * @property {Map<string, CjsCharacterType>} types The chosen `.type` of each part whose part type lists its options as
 *   `.type`s, by part type name; a part whose option no `.type` names has none.
 * @property {Map<string, CjsCharacterPart>} parts Every part record the rules read, by name (its folder's `res:` path):
 *   each option's part folder and variation folder, each dependant's folder and variation folder, and each body
 *   carrier's folder.
 * @property {string[]} bodyPieces The folders of the generic's garment dependant categories that hold a model, in
 *   category order: the body pieces a garment can ask for.
 */

/**
 * One option's facts, read from the catalogue copies: what it occludes and brings with it.
 * @typedef {Object} CjsAvatarOptionFacts
 * @property {string} path The option's item folder below the sex's root.
 * @property {string} part The part folder its `.type` names below the root, or the item folder.
 * @property {string} variation Its variation, or "".
 * @property {string[]} folders The folders its metadata is read from, the variation's first (`res:` paths).
 * @property {string[]} occludes What it occludes: its own `occludesModifiers` and its dependants', cut to paths.
 * @property {string[]} ownOccludes Its own `occludesModifiers`, cut to paths.
 * @property {string[]} dependants Its `dependantModifiers` outside the utility shapes, cut to paths.
 * @property {{ utility: { requests: object[], occlusions: object[] }, promoted: { dependants: object[],
 *   withoutMetadata: string[] } }} fitting Its own utility shapes, and its dependants' shapes.
 */

/**
 * One body carrier, as the rules read it: its folder below the root, its category, whether it is a garment's own body
 * piece, what it occludes, its utility shapes, and whether it is shown.
 * @typedef {{ part: string, category: string, path: string, garment: boolean, occludes: string[], utility: { requests:
 *   object[], occlusions: object[] }, shown: boolean }} CjsAvatarCarrier
 */

/**
 * The effective outfit the rules walk: the paper doll part types the definition has, their parts, whether each is
 * worn after the exclusive groups and held parts, and each option's facts.
 * @typedef {{ names: string[], parts: Map<string, CjsAvatarPart>, enabled: Map<string, boolean>,
 *   resolved: Map<string, CjsAvatarOptionFacts>, partTypes: Map<string, CjsAvatarDataPartType> }} CjsAvatarRulesState
 */

/**
 * One build's rule result.
 * @typedef {Object} CjsAvatarRulesResult
 * @property {string[]} parts The part types the build applies: worn, not suppressed, in the catalogue's order.
 * @property {string[]} suppressed The suppressed part types, sorted.
 * @property {string[]} cyclic The part types a suppression cycle kept active.
 * @property {CjsAvatarCarrier[]} carriers The body carriers, each shown or not.
 * @property {Array<{ path: string, owner: string, diffuseOwner: string, shown: boolean, state: number }>} dependants
 *   Each drawn dependant mesh's state.
 * @property {{ weights: Object<string, number>, suppressed: string[], conflicts: string[], inactive: string[],
 *   cyclic: string[] }} fitting The fitting weights.
 */


/**
 * The paper doll rules: applies the part-type rules to a definition. Exclusive parts, held parts, suppression, body
 * carrier visibility, dependant meshes and fitting weights (tucks among them). Synchronous, no geometry; the rules
 * themselves are data and this class holds none. Called by the avatar factory with what it read from the catalogue.
 * The rules compute: they never change the definition. A part the exclusive groups leave out stays as it is in the
 * definition; switching it off is the controller's when the user puts on the part that excludes it.
 *
 * Moved from `CjsPaperDollInstance`'s statics and `CjsCharacterAppearanceResolver`, bodies unchanged except where a
 * tag says; the library's lookups they were fed by (`FetchOptionPart`, `FetchDependantPart`, `FetchPartMetadata`,
 * `FetchBodyCarriers`, `decodeModifiers`) read the catalogue copies handed in instead.
 *
 * No Carbon class: the client's paper doll is Python. Ours (extensions register).
 */
@meta.define("CjsAvatarRules")
export class CjsAvatarRules
{

    /**
     * Runs the rules over a definition once: the effective outfit (exclusive groups, then held parts), the suppression
     * walk, the body carriers shown, the dependant meshes drawn and the fitting weights. The worn parts are the fitting
     * items, then the shown carriers, as the host fed them (`bodyComposition.js:156-189`, `bodyCarriers.js:85-88`).
     * A failed part (`excluded`) is left out of the effective outfit, as today's failed optional parts are
     * (`CjsPaperDollInstance.ready`, `CjsPaperDollInstance.js:972-976`): it is suppressed, occludes nothing and fits
     * nothing.
     * @param {CjsAvatarDefinition} definition The definition; not changed.
     * @param {CjsAvatarRulesData} data What the avatar factory read from the catalogue for it.
     * @param {string[]} [excluded] The part types whose parts failed to build.
     * @returns {CjsAvatarRulesResult}
     */
    static apply(definition, data, excluded = [])
    {
        const { generic } = data;
        const root = generic.sexes.find(sex => sex.name === definition.sex).root;
        const state = CjsAvatarRules.readState(definition, data, root);

        // The effective outfit; the definition keeps its own switches.
        const groups = generic.exclusiveParts.map(group => group.members.map(member => member.str));
        for (const name of CjsAvatarRules.exclusiveParts(state, groups, excluded)) state.enabled.set(name, false);
        for (const name of CjsAvatarRules.heldParts(state, excluded)) state.enabled.set(name, true);

        const { suppressed, cyclic } = CjsAvatarRules.suppress(state, excluded);
        const worn = CjsAvatarRules._Worn(state, excluded).map(item => item.name);
        const parts = worn.filter(name => !suppressed.includes(name));

        // The worn parts as fitting items, each with the shapes of the dependants that are there.
        const ownOccludes = parts.map(name => state.resolved.get(name).ownOccludes);
        const items = worn.map(name => CjsAvatarRules.createGarmentFittingItem(name, state.partTypes.get(name).partCategory, state.resolved.get(name), ownOccludes));

        // Only the parts still drawn hide body carriers; each shown carrier is a fitting item too.
        const drawn = items.filter(item => !suppressed.includes(item.owner));
        const carriers = CjsAvatarRules.bodyCarriers(root, generic, data);
        for (const carrier of carriers)
        {
            carrier.shown = CjsAvatarRules.carrierShown(carrier, drawn);
            if (carrier.shown) items.push(CjsAvatarRules.createFittingItem(carrier.part, carrier.category, carrier));
        }

        const fitting = CjsAvatarRules.fitting(generic.bakeOrder, items, { suppressed, cyclic });

        // The values the dependant meshes read: each owner's option while it is worn, and its state member.
        const value = {};
        for (const entry of generic.meshDependants)
        {
            for (const name of [ entry.owner, entry.diffuseOwner || entry.owner ])
            {
                value[name] ??= { option: CjsAvatarRules._IsOn(state, name) ? CjsAvatarRules.optionKey(state.parts.get(name)) : "" };
            }
            if (entry.state) value[entry.owner][entry.state] = state.parts.has(entry.owner) ? state.parts.get(entry.owner)[entry.state] : 0;
        }
        const dependantsOf = member => state.resolved.has(member) ? state.resolved.get(member).dependants : [];
        const dependants = CjsAvatarRules.meshDependantStates(generic.meshDependants, value, new Set(suppressed), dependantsOf, ownOccludes);

        return { parts, suppressed, cyclic, carriers, dependants, fitting };
    }

    /**
     * The outfit as the definition states it: each paper doll part type the definition has a part for (the archetype
     * is the foundation, not a worn part), its switch, and its option's facts (`optionPart`). An option whose facts do
     * not read is logged and left unresolved, so it is not walked, as today's unresolved option is not.
     * @param {CjsAvatarDefinition} definition The definition.
     * @param {CjsAvatarRulesData} data The catalogue copies.
     * @param {string} root The sex's paper doll root.
     * @returns {CjsAvatarRulesState}
     */
    static readState(definition, data, root)
    {
        const names = [], parts = new Map(), enabled = new Map(), resolved = new Map();
        for (const [ name, partType ] of data.partTypes)
        {
            const part = definition.GetPart(name);
            if (partType.archetype || part === null) continue;
            names.push(name);
            parts.set(name, part);
            enabled.set(name, part.enabled);
            if (!CjsAvatarRules.hasOption(part)) continue;

            try
            {
                const facts = CjsAvatarRules.optionPart(root, partType, part, data);
                if (facts !== null) resolved.set(name, facts);
                else CcpLog.CCP_LOGWARN("Avatar rules: %s's option %s is not in the catalogue", name, CjsAvatarRules.optionKey(part));
            }
            catch (error)
            {
                CcpLog.CCP_LOGERR("Avatar rules: %s's option %s does not read: %s", name, CjsAvatarRules.optionKey(part), error.message);
            }
        }
        return { names, parts, enabled, resolved, partTypes: data.partTypes };
    }

    /**
     * Whether a part names an option: a chosen option, or a folder a recipe names (today's `recipe` option).
     * @param {CjsAvatarPart} part The part.
     * @returns {boolean}
     */
    static hasOption(part)
    {
        return part.option !== "" || part.recipePath !== "";
    }

    /**
     * A part's option as the rules name it: its option, or the folder a recipe names.
     * @param {CjsAvatarPart} part The part.
     * @returns {string}
     */
    static optionKey(part)
    {
        return part.option !== "" ? part.option : part.recipePath;
    }

    /**
     * Whether a part is worn in the effective outfit: on, with an option.
     * @param {CjsAvatarRulesState} state The outfit.
     * @param {string} name The part type's name.
     * @returns {boolean}
     */
    static _IsOn(state, name)
    {
        return state.enabled.get(name) === true && CjsAvatarRules.hasOption(state.parts.get(name));
    }

    /**
     * Where one option's facts are read: its item folder below the root (`FetchOptions`,
     * `CjsCharacterLibraryManager.js:730-753`; a recipe's folder, `FetchRecipeOption`, :1768-1774), and the part
     * folder and variation its `.type` names (`FetchOptionPart`, :799-814), or the item folder. The avatar factory
     * asks it which records to load. Null for a `.type` option the catalogue holds no `.type` for.
     * @param {string} root The sex's paper doll root.
     * @param {CjsAvatarDataPartType} partType The part type's rules.
     * @param {CjsAvatarPart} part The part, with an option (`hasOption`).
     * @param {CjsCharacterType|undefined} type The `.type` its option names, for a part type whose options are `.type`s.
     * @returns {{ path: string, base: string, variation: string }|null} The item folder below the root, the part
     *   folder's `res:` path and the variation, or "".
     */
    static optionFolder(root, partType, part, type)
    {
        if (part.option === "") return { path: part.recipePath, base: root + part.recipePath, variation: part.recipeVariation };
        if (partType.options === "type")
        {
            if (type === undefined) return null;
            // Res paths are case-insensitive and indexed lowercase; some types name their part in mixed case.
            return { path: type._pdpID.slice(root.length, type._pdpID.lastIndexOf("/types/")), base: root + type.partPath.toLowerCase(), variation: type.variation };
        }
        const path = partType.options === "self" ? partType.category : partType.category + "/" + part.option;
        return { path, base: root + path, variation: "" };
    }

    /**
     * One option's facts from the catalogue copies, as today's library and garment source read them: where it is
     * (`optionFolder`); the folders its metadata is read from, the variation's own first where it has one
     * (`FetchOptionPart`, `CjsCharacterLibraryManager.js:806-818`); that metadata decoded (`decodeModifiers`); and its
     * dependants' metadata (`dependantPart`), which adds what they occlude and the shapes they bring
     * (`CjsPaperDollMaterialSource._Resolve`, `CjsPaperDollMaterialSource.js:237-252`). Null when the catalogue holds
     * no `.type` for it.
     * @param {string} root The sex's paper doll root.
     * @param {CjsAvatarDataPartType} partType The part type's rules.
     * @param {CjsAvatarPart} part The part, with an option (`hasOption`).
     * @param {CjsAvatarRulesData} data The catalogue copies.
     * @returns {CjsAvatarOptionFacts|null}
     * @throws {Error} For a metadata entry no rule reads (`decodeModifiers`).
     */
    static optionPart(root, partType, part, data)
    {
        const where = CjsAvatarRules.optionFolder(root, partType, part, data.types.get(partType.name));
        if (where === null) return null;
        const { path, base, variation } = where;

        // A variation without its own folder (v0) is the part's folder itself.
        const own = base + "/" + variation;
        const folders = variation !== "" && data.parts.has(own) ? [ own, base ] : [ base ];
        const metadata = CjsAvatarRules._FirstMetadata(data, folders);
        const decoded = metadata
            ? CjsAvatarRules.decodeModifiers(metadata, metadata._pdpID)
            : { occludes: [], dependants: [], shapes: { requests: [], occlusions: [] } };

        // The option occludes what its dependants' metadata occludes as well (dependantOccludes).
        const dependantParts = decoded.dependants.map(dependant => CjsAvatarRules.dependantPart(root, dependant, variation, data));
        const occludes = [ ...new Set([ ...decoded.occludes, ...CjsAvatarRules.dependantOccludes(dependantParts.filter(Boolean)) ]) ];
        const promoted = { dependants: [], withoutMetadata: [] };
        decoded.dependants.forEach((dependant, index) =>
        {
            if (/^utilityshapes\//iu.test(dependant)) return;
            const record = dependantParts[index];
            if (record) promoted.dependants.push({ path: record.path, ...CjsAvatarRules.dependantShapes([ record ]) });
            else promoted.withoutMetadata.push(root + dependant.toLowerCase() + "/");
        });

        return {
            path, part: base.slice(root.length), variation, folders, occludes, ownOccludes: decoded.occludes,
            dependants: decoded.dependants, fitting: { utility: decoded.shapes, promoted }
        };
    }

    /**
     * A dependant's metadata, decoded: its folder's version for the owner's variation where that folder has one, else
     * its own; null where neither holds one. Ported from `CjsCharacterLibraryManager.FetchDependantPart`
     * (`CjsCharacterLibraryManager.js:880-891`) over the catalogue copies.
     * @param {string} root The sex's paper doll root.
     * @param {string} path The dependant's modifier path as the owner names it (`accessories/masks/mask_big_F`).
     * @param {string} variation The owner's variation (`v6`), or "".
     * @param {CjsAvatarRulesData} data The catalogue copies.
     * @returns {{ path: string, metadataPath: string, occludes: string[], dependants: string[], shapes: object }|null}
     * @throws {Error} For an entry no rule reads (`decodeModifiers`).
     */
    static dependantPart(root, path, variation, data)
    {
        const lower = path.toLowerCase(), folder = root + lower;
        const metadata = CjsAvatarRules._FirstMetadata(data, variation ? [ folder + "/" + variation, folder ] : [ folder ]);
        if (metadata === null) return null;
        return { path: lower, metadataPath: metadata._pdpID, ...CjsAvatarRules.decodeModifiers(metadata, metadata._pdpID, lower) };
    }

    /**
     * The metadata of the first folder that holds one, among the catalogue copies; null when none does.
     * @param {CjsAvatarRulesData} data The catalogue copies.
     * @param {string[]} folders The folders' `res:` paths, most specific first.
     * @returns {object|null} The `metadata.yaml` record, its `_pdpID` its path.
     */
    static _FirstMetadata(data, folders)
    {
        for (const folder of folders)
        {
            const record = data.parts.get(folder);
            if (record !== undefined && record.metadata !== null) return record.metadata;
        }
        return null;
    }

    /**
     * One sex's body carriers, as the rules read them: the nude parts; the dependants each names in its own carrier
     * categories (the torso's sleeves, from its metadata); then every model folder in the garments' dependant categories
     * (`bodyPieces`), a garment's own body piece (`garment` true). Each with its category (the dependant category the
     * data names that holds it, else its first folder) and its metadata's occludes and utility shapes. Ported from
     * `CjsCharacterLibraryManager.FetchBodyCarriers` (`CjsCharacterLibraryManager.js:393-440`) and the carrier record
     * `CjsPaperDollInstance.PrepareBodyCarrierAssembly` makes of it (`CjsPaperDollInstance.js:488-492`).
     * @adapted no model: a carrier's model, its meshes and what replaces them are the body build's (layer 8).
     * @param {string} root The sex's paper doll root.
     * @param {CjsAvatarDataGeneric} generic The generic's carriers and garment dependant categories.
     * @param {CjsAvatarRulesData} data The catalogue copies, with the body pieces listed.
     * @returns {CjsAvatarCarrier[]} The carriers, each not shown until `apply` decides.
     * @throws {Error} For a metadata entry no rule reads (`decodeModifiers`).
     */
    static bodyCarriers(root, generic, data)
    {
        const parts = generic.bodyCarriers, garmentDependants = generic.bodyCarrierGarmentDependants.map(value => value.str);
        // The dependant categories the data names; any other carrier's category is its first folder.
        const categories = [ ...parts.flatMap(part => part.dependants.map(value => value.str)), ...garmentDependants ];

        // The nude parts, then the dependants each names in its own carrier categories.
        const own = parts.map(part => part.path);
        for (const part of parts.filter(value => value.dependants.length))
        {
            const metadata = CjsAvatarRules._FirstMetadata(data, [ root + part.path ]);
            const decoded = metadata ? CjsAvatarRules.decodeModifiers(metadata, metadata._pdpID) : null;
            for (const dependant of decoded ? decoded.dependants.map(value => value.toLowerCase()) : [])
                if (part.dependants.some(category => dependant.startsWith(category.str + "/"))) own.push(dependant);
        }

        // The garments' own body pieces.
        const paths = new Set(own);
        for (const name of data.bodyPieces) paths.add(name.slice(root.length));

        const carriers = [];
        for (const path of paths)
        {
            const metadata = CjsAvatarRules._FirstMetadata(data, [ root + path ]);
            const decoded = metadata ? CjsAvatarRules.decodeModifiers(metadata, metadata._pdpID) : null;
            carriers.push({
                part: path, category: categories.find(category => path.startsWith(category + "/")) ?? path.slice(0, path.indexOf("/")), path,
                garment: !own.includes(path), occludes: decoded ? decoded.occludes : [], utility: decoded ? decoded.shapes : { requests: [], occlusions: [] },
                shown: false
            });
        }
        return carriers;
    }

    /**
     * The parts the exclusive groups leave out: at most one part of each group is worn (on with an option); when two
     * are, the later part in the group stays and the others are returned. The caller leaves them out of the outfit.
     *
     * Moved from `CjsPaperDollInstance.exclusiveParts` (`CjsPaperDollInstance.js:253-264`).
     * @adapted the rules never change the definition and hold no state: the parts are returned, not switched off, and
     *   with no earlier state the later part stays, today's case for a restored character. The part switched on last
     *   staying is the controller's: it switches the other off when the user puts one on (layer 10).
     * @param {CjsAvatarRulesState} state The outfit.
     * @param {string[][]} groups The groups, each its part type names.
     * @param {string[]} [excluded] Failed optional parts omitted from the effective outfit.
     * @returns {string[]} The parts left out.
     */
    static exclusiveParts(state, groups, excluded = [])
    {
        const off = [];
        for (const group of groups)
        {
            const worn = group.filter(name => !excluded.includes(name) && CjsAvatarRules._IsOn(state, name));
            const keep = worn.length > 1 ? worn[worn.length - 1] : worn[0] ?? null;
            for (const name of worn) if (name !== keep) off.push(name);
        }
        return off;
    }

    /**
     * The parts that are not overridable (`CjsAvatarPart.overridable`) and are switched off while no part that is still
     * worn (on, resolved, and not itself suppressed: `suppress` over the parts as they are) occludes them: the rules
     * wear them. Coverage is decided once, before the held parts return, so holding and suppressing do not loop; an
     * occluder still removes a held part from every bake (`suppress`, run after).
     *
     * Moved from `CjsPaperDollInstance.heldParts` (`CjsPaperDollInstance.js:302-318`). Its part's option is listed when
     * the catalogue read its facts.
     * @param {CjsAvatarRulesState} state The outfit.
     * @param {string[]} [excluded] Failed optional parts.
     * @returns {string[]} Parts the rules wear.
     */
    static heldParts(state, excluded = [])
    {
        // What is actually worn: the worn parts the suppression walk leaves.
        const { suppressed } = CjsAvatarRules.suppress(state, excluded), held = [];
        const worn = CjsAvatarRules._Worn(state, excluded).filter(item => !suppressed.includes(item.name));
        for (const name of state.names)
        {
            const part = state.parts.get(name);
            if (excluded.includes(name) || part.overridable || state.enabled.get(name) || !CjsAvatarRules.hasOption(part)) continue;
            const option = state.resolved.get(name);
            if (option === undefined) continue;
            const category = state.partTypes.get(name).partCategory;
            const target = { name, category, path: option.path };
            if (worn.some(by => CjsAvatarRules._Occludes(by, target))) continue;
            held.push(name);
        }
        return held;
    }

    /**
     * The worn parts (on, with an option, resolved): each one's name, category, path (its option's item folder) and
     * what it occludes. Moved from `CjsPaperDollInstance._Worn` (`CjsPaperDollInstance.js:330-341`); the category is the
     * part type's (`partCategory`).
     * @param {CjsAvatarRulesState} state The outfit.
     * @param {string[]} [excluded] Failed optional parts omitted from the effective outfit.
     * @returns {Array<{ name: string, category: string, path: string, occludes: string[] }>}
     */
    static _Worn(state, excluded = [])
    {
        return state.names.filter(name => !excluded.includes(name) && CjsAvatarRules._IsOn(state, name) && state.resolved.has(name)).map(name =>
        {
            const option = state.resolved.get(name);
            return { name, category: state.partTypes.get(name).partCategory, path: option.path, occludes: option.occludes };
        });
    }

    /**
     * Whether a worn part occludes another: one of its occludes names the other's category, or its path or a folder
     * above. Moved from `CjsPaperDollInstance._Occludes` (`CjsPaperDollInstance.js:349-352`).
     * @param {{ name: string, occludes: string[] }} by The occluding part.
     * @param {{ name: string, category: string, path: string }} target The other part.
     * @returns {boolean}
     */
    static _Occludes(by, target)
    {
        return by.name !== target.name && by.occludes.some(path => path === target.category || CjsAvatarRules.occludes([ path ], target.path));
    }

    /**
     * Whether occlusion targets cover a modifier path: a target names the path itself or a folder above it
     * (`accessories/browbase` covers `accessories/browbase/browbase_01`). Moved from `CjsPaperDollDefinition.occludes`
     * (`CjsPaperDollDefinition.js:369-372`).
     * @param {string[]} targets Occlusion targets.
     * @param {string} path A modifier path below the paper doll root.
     * @returns {boolean}
     */
    static occludes(targets, path)
    {
        return path !== "" && targets.some(target => target === path || path.startsWith(target + "/"));
    }

    /**
     * Which parts are suppressed: the suppression walk (`resolveSuppressions`) over every worn part whose option is
     * resolved, an edge where one's occludes names another's category or option path. Suppression runs from the roots;
     * a cycle stays active. A suppressed part leaves every target's bake. Moved from `CjsPaperDollInstance.suppress`
     * (`CjsPaperDollInstance.js:373-385`).
     * @param {CjsAvatarRulesState} state The outfit.
     * @param {string[]} [excluded] Failed optional parts omitted from the effective outfit.
     * @returns {{ suppressed: string[], cyclic: string[] }} The suppressed parts and the parts a cycle kept active.
     */
    static suppress(state, excluded = [])
    {
        const worn = CjsAvatarRules._Worn(state, excluded);
        const edges = new Map();
        for (const target of worn) for (const by of worn)
        {
            if (by === target || !CjsAvatarRules._Occludes(by, target)) continue;
            if (!edges.has(target)) edges.set(target, []);
            edges.get(target).push({ owner: by, rules: new Set([ "occludesModifiers" ]) });
        }
        const { cyclic, applied } = CjsAvatarRules.resolveSuppressions(worn, edges);
        return { suppressed: [ ...new Set([ ...excluded, ...[ ...applied.keys() ].map(item => item.name) ]) ].sort(), cyclic: cyclic.map(item => item.name) };
    }

    /**
     * Walks the selections' suppression graph: an edge says `owner` suppresses `target`. A selection on a cycle stays
     * active. Otherwise suppression runs from the roots (active selections no active selection suppresses, outside a
     * shared cycle), so a suppressed selection's own edges stop applying: if A suppresses B and B suppresses C, C stays
     * active. Moved from `CjsCharacterAppearanceResolver.resolveSuppressions` (`CjsCharacterAppearanceResolver.js:21-53`).
     * @param {any[]} nodes The selections, in order.
     * @param {Map<any, {owner: any, rules: Set<string>}[]>} suppressions Edges by target: who suppresses it, and through which rules.
     * @returns {{cyclic: any[], applied: Map<any, {owner: any, rules: Set<string>}[]>}}
     *   The selections left active by a cycle, in node order, and each suppressed selection with the edges that applied, in application order.
     */
    static resolveSuppressions(nodes, suppressions)
    {
        const cyclic = nodes.filter(value =>
            HasSuppressionPath(suppressions, value, value));

        const active = new Set(nodes);
        const applied = new Map();
        while (true)
        {
            const roots = [ ...active ].filter(target =>
                !(suppressions.get(target) ?? []).some(value =>
                    active.has(value.owner)
                    && !ShareSuppressionCycle(suppressions, value.owner, target)));
            const next = new Map();
            for (const owner of roots)
            {
                for (const [ target, owners ] of suppressions)
                {
                    if (!active.has(target)
                        || ShareSuppressionCycle(suppressions, owner, target)) continue;
                    const value = owners.find(candidate => candidate.owner === owner);
                    if (!value) continue;
                    if (!next.has(target)) next.set(target, []);
                    next.get(target).push(value);
                }
            }
            if (!next.size) break;
            for (const [ target, owners ] of next)
            {
                active.delete(target);
                applied.set(target, owners);
            }
        }
        return { cyclic, applied };
    }

    /**
     * Whether a body carrier is shown: not while a worn item fills its category (a shoe is a `feet` option, as
     * `feet_nude` is) or occludes its category or path (`bottomouter/spacesuit_01` occludes `bottominner`; jackets the
     * sleeves); and a garment's own body piece only while a worn item names it among its dependants. Moved from
     * `CjsPaperDollInstance.carrierShown` (`CjsPaperDollInstance.js:399-404`).
     * @param {{ part: string, category: string, path: string, garment: boolean }} carrier The carrier: its lower-case
     *   part path, its category and the path occlusions are matched against.
     * @param {Array<{ category: string, occludes: string[], dependants: string[] }>} worn The worn items.
     * @returns {boolean} Whether it is shown.
     */
    static carrierShown(carrier, worn)
    {
        if (carrier.garment && !worn.some(item => item.dependants.some(path => path.toLowerCase() === carrier.part))) return false;
        return !worn.some(item => item.category === carrier.category
            || item.occludes.some(target => target === carrier.category || CjsAvatarRules.occludes([ target ], carrier.path)));
    }

    /**
     * Each drawn dependant mesh's state for one build, by the generic's entries: shown while its owner is worn with an
     * option, not suppressed, its option lists the dependant, and no worn part's own occludes remove it
     * (`dependantMeshShown`); its diffuse supplier must also be worn and unsuppressed. An empty diffuseOwner uses the
     * requesting owner. Its version is the owner's state member while shown, or 0 without a state member. Moved from
     * `CjsPaperDollInstance.meshDependantStates` (`CjsPaperDollInstance.js:421-433`).
     * @param {Array<{ path: string, owner: string, diffuseOwner: string, state: string }>} entries The generic's entries.
     * @param {object} value Each owner's option while worn (`value[owner].option`) and its state member.
     * @param {Set<string>} suppressed The suppressed parts (`suppress`).
     * @param {(member: string, option: string) => string[]} dependantsOf The worn option's dependants.
     * @param {string[][]} ownOccludes The worn, unsuppressed parts' own occludes (`dependantMeshShown`).
     * @returns {Array<{ path: string, owner: string, diffuseOwner: string, shown: boolean, state: number }>} One per entry, in order.
     */
    static meshDependantStates(entries, value, suppressed, dependantsOf, ownOccludes)
    {
        return entries.map(entry =>
        {
            const owner = value[entry.owner];
            const diffuseOwner = entry.diffuseOwner || entry.owner;
            const diffuse = value[diffuseOwner];
            const shown = owner.option !== "" && !suppressed.has(entry.owner) && dependantsOf(entry.owner, owner.option).includes(entry.path)
                && diffuse.option !== "" && !suppressed.has(diffuseOwner)
                && CjsAvatarRules.dependantMeshShown(entry.path, ownOccludes);
            return { path: entry.path, owner: entry.owner, diffuseOwner, shown, state: shown && entry.state ? owner[entry.state] : 0 };
        });
    }

    /**
     * The utility shapes a worn part's dependants add to its fitting (the tuck rule): every dependant's utility-shape
     * requests and its occlusions, which protect no owner. Moved from `CjsPaperDollInstance.dependantShapes`
     * (`CjsPaperDollInstance.js:823-826`).
     * @param {Array<{ shapes: { requests: object[], occlusions: object[] } }>} dependants The dependants, decoded.
     * @returns {{ requests: object[], occlusions: object[] }} The shapes to add.
     */
    static dependantShapes(dependants)
    {
        return { requests: dependants.flatMap(dependant => dependant.shapes.requests), occlusions: dependants.flatMap(dependant => dependant.shapes.occlusions) };
    }

    /**
     * What a worn part's dependants occlude, for the suppression walk: every entry of each dependant's
     * `occludesModifiers` outside the utility shapes, cut to its path; the owner occludes them as if it stated them.
     * Moved from `CjsPaperDollInstance.dependantOccludes` (`CjsPaperDollInstance.js:840-843`).
     * @param {Array<{ occludes: string[] }>} dependants The dependants, decoded.
     * @returns {string[]} The occluded paths, each once, in order.
     */
    static dependantOccludes(dependants)
    {
        return [ ...new Set(dependants.flatMap(dependant => dependant.occludes)) ];
    }

    /**
     * Which of a worn part's dependants are there for the tuck rule (`dependantShapes`): the same ones whose mesh draws
     * (`dependantMeshShown`), those no worn, unsuppressed part's own `occludesModifiers` remove. Moved from
     * `CjsPaperDollInstance.shownDependants` (`CjsPaperDollInstance.js:859-862`).
     * @template {{ path: string }} T
     * @param {T[]} dependants The part's dependants, each with its lower-case modifier path.
     * @param {string[][]} ownOccludes Each worn, unsuppressed part's own occludes.
     * @returns {T[]} The dependants no list removes, in order.
     */
    static shownDependants(dependants, ownOccludes)
    {
        return dependants.filter(dependant => CjsAvatarRules.dependantMeshShown(dependant.path, ownOccludes));
    }

    /**
     * Whether a dependant's mesh draws: only a worn, unsuppressed part's own `occludesModifiers` remove it. Moved from
     * `CjsPaperDollInstance.dependantMeshShown` (`CjsPaperDollInstance.js:875-878`).
     * @param {string} path The dependant's modifier path (`dependants/drape/standard`).
     * @param {string[][]} ownOccludes Each worn, unsuppressed part's own occludes.
     * @returns {boolean} True while no part's own metadata occludes it.
     */
    static dependantMeshShown(path, ownOccludes)
    {
        return !ownOccludes.some(list => CjsAvatarRules.occludes(list, path));
    }

    /**
     * Labels one worn item's own and promoted utility shapes for the fitting walk. Its own occlusions protect no
     * owner; promoted dependant occlusions keep their decoded protection. Moved from
     * `CjsPaperDollInstance.CreateFittingItem` (`CjsPaperDollInstance.js:891-904`), camel-cased as a static.
     * @param {string} owner The wearing part type or carrier part.
     * @param {string} category The item's category.
     * @param {{ path: string, occludes: string[], utility: { requests: object[], occlusions: object[] } }} record The worn option or carrier.
     * @param {?{ requests: object[], occlusions: object[] }} [promoted] Shown dependant shapes.
     * @returns {{ owner: string, category: string, path: string, occludes: string[], requests: object[], occlusions: object[] }} The fitting item.
     */
    static createFittingItem(owner, category, record, promoted = null)
    {
        return {
            owner,
            category,
            path: record.path,
            occludes: record.occludes,
            requests: [ ...record.utility.requests, ...(promoted ? promoted.requests : []) ].map(request => ({ ...request, owner })),
            occlusions: [
                ...record.utility.occlusions.map(occlusion => ({ ...occlusion, protectedOwner: null, owner })),
                ...(promoted ? promoted.occlusions : []).map(occlusion => ({ ...occlusion, owner }))
            ]
        };
    }

    /**
     * One worn option's fitting item, with the shapes of its dependants that are there. Moved from
     * `CjsPaperDollInstance.CreateGarmentFittingItem` (`CjsPaperDollInstance.js:914-920`), camel-cased as a static.
     * @adapted the category is handed in, the part type's, for `CjsCharacterLibraryManager.partCategory(member)`.
     * @param {string} member The wearing part type.
     * @param {string} category Its category (`partCategory`).
     * @param {CjsAvatarOptionFacts} option The worn option's facts.
     * @param {string[][]} ownOccludes The worn, unsuppressed parts' own occludes.
     * @returns {object} The fitting item, with the option's dependant paths.
     */
    static createGarmentFittingItem(member, category, option, ownOccludes)
    {
        const kept = CjsAvatarRules.shownDependants(option.fitting.promoted.dependants, ownOccludes);
        const shapes = { requests: kept.flatMap(dependant => dependant.requests), occlusions: kept.flatMap(dependant => dependant.occlusions) };
        return { ...CjsAvatarRules.createFittingItem(member, category, { ...option, utility: option.fitting.utility }, shapes), dependants: option.dependants };
    }

    /**
     * The fitting of the worn items (the worn parts and the shown body carriers): every item is active unless the
     * suppression walk suppressed its owner. The active items' utility shapes resolve by `resolveUtilityShapes`: an
     * occluded shape is dropped, and a conflict between weighted settings goes to the part later in the bake order; a
     * body carrier has none. Differing weights left unresolved apply nothing. Moved from `CjsPaperDollInstance.fitting`
     * (`CjsPaperDollInstance.js:938-953`).
     * @adapted a part's layer is its place in the catalogue's bake order, for `CjsPaperDollDefinition.GetLayer`'s rank:
     *   the order replaces the ranks (character plan, Rules), so two parts never share one.
     * @param {string[]} bakeOrder The part types in bake order (the generic's).
     * @param {Array<{ owner: string, requests: object[], occlusions: object[] }>} items The worn items.
     * @param {{ suppressed: string[], cyclic: string[] }} suppression The suppression walk.
     * @returns {{ weights: Object<string, number>, suppressed: string[], conflicts: string[], inactive: string[],
     *   cyclic: string[] }} The morph weights by lower-case target name, the modifier paths with suppressed requests,
     *   the paths in conflict, the suppressed items' owners and the walk's cyclic parts.
     */
    static fitting(bakeOrder, items, suppression)
    {
        const { suppressed, cyclic } = suppression;
        const active = items.filter(item => !suppressed.includes(item.owner));
        const layer = owner => bakeOrder.includes(owner) ? bakeOrder.indexOf(owner) : null;
        const groups = CjsAvatarRules.resolveUtilityShapes(active.flatMap(item => item.requests), active.flatMap(item => item.occlusions), layer);
        const weights = {};
        for (const group of groups) if (!group.conflict) for (const request of group.retained) weights[request.targetName.toLowerCase()] = request.weight;
        return {
            weights,
            suppressed: groups.filter(group => group.suppressed.length).map(group => group.modifierPath),
            conflicts: groups.filter(group => group.conflict).map(group => group.modifierPath),
            inactive: items.filter(item => suppressed.includes(item.owner)).map(item => item.owner),
            cyclic
        };
    }

    /**
     * A part's or dependant's `metadata.yaml` lists, resolved: `occludes` and `dependants` are the entries outside
     * `utilityshapes/`, cut to their paths; `shapes` the utility requests (`decodeUtilityShape`) and occlusions
     * (`decodeUtilityOcclusion`). A dependant's every `dependantModifiers` entry is a utility request (the tuck rule),
     * and its occlusions protect no owner. Every entry decodes or throws. Moved from
     * `CjsCharacterLibraryManager.decodeModifiers` (`CjsCharacterLibraryManager.js:846-867`).
     * @param {{ dependantModifiers: Array<{ path: string, weight: ?number }>, occludesModifiers: Array<{ path: string, weight: ?number }> }} metadata
     *   The two lists, as the character format reads them.
     * @param {string} metadataPath The file they were read from, for errors.
     * @param {string} [dependant=""] The dependant's modifier path, or "" for a worn part.
     * @returns {{ occludes: string[], dependants: string[], shapes: { requests: object[], occlusions: object[] } }}
     * @throws {Error} For an entry no rule reads, naming the dependant kind, the entry and the file.
     */
    static decodeModifiers(metadata, metadataPath, dependant = "")
    {
        const isUtility = entry => /^utilityshapes\//iu.test(entry.path);
        const cut = entries => [ ...new Set(entries.filter(entry => !isUtility(entry)).map(entry => entry.path)) ];
        const missing = (list, entry) => new Error("No paper doll rule for the " + (dependant ? dependant.split("/").slice(0, 2).join("/") + " " : "")
            + list + " entry " + entry.path + (entry.weight === null ? "" : " (weight " + entry.weight + ")") + " in " + metadataPath);
        const requests = [], occlusions = [];
        for (const entry of dependant ? metadata.dependantModifiers : metadata.dependantModifiers.filter(isUtility))
        {
            const request = CjsAvatarRules.decodeUtilityShape(entry);
            if (request === null) throw missing("dependantModifiers", entry);
            requests.push(request);
        }
        for (const entry of metadata.occludesModifiers.filter(isUtility))
        {
            const occlusion = CjsAvatarRules.decodeUtilityOcclusion(entry);
            if (occlusion === null) throw missing("occludesModifiers", entry);
            occlusions.push(dependant ? { ...occlusion, protectedOwner: null } : occlusion);
        }
        return { occludes: cut(metadata.occludesModifiers), dependants: dependant ? [] : cut(metadata.dependantModifiers), shapes: { requests, occlusions } };
    }

    /**
     * A dependant modifier's weight: a typed relation's weight wins, then the weight its metadata states, and a
     * modifier that states none is at 1. Moved from `CjsCharacterAppearanceResolver.dependantWeight`
     * (`CjsCharacterAppearanceResolver.js:63-67`).
     * @param {{ weight: ?number }} modifier The modifier, as the character format reads it.
     * @param {?number} [relationWeight=null] A typed relation's weight.
     * @returns {number}
     */
    static dependantWeight(modifier, relationWeight = null)
    {
        if (relationWeight !== null && relationWeight !== undefined) return relationWeight;
        return modifier.weight === null || modifier.weight === undefined ? 1 : modifier.weight;
    }

    /**
     * One `dependantModifiers` entry as a utility-shape request: its weight (`dependantWeight`: zero and >1 allowed,
     * never clamped). A path outside `utilityshapes/` is unresolved. Moved from
     * `CjsCharacterAppearanceResolver.decodeUtilityShape` (`CjsCharacterAppearanceResolver.js:80-94`).
     * @param {{ path: string, weight: ?number }} modifier The entry, as the character format reads it.
     * @param {number|null} [relationWeight=null] A typed relation's weight; it wins over the stated one.
     * @param {string} [relationPath=""] A typed relation's modifier path; when not empty it wins over the entry's path.
     * @returns {{modifierPath: string, targetName: string, weight: number, explicitWeight: boolean}|null}
     *   The lower-case normalized path, the morph target (the path's last segment, as authored), and its weight; null when unresolved.
     */
    static decodeUtilityShape(modifier, relationWeight = null, relationPath = "")
    {
        const base = modifier.path;
        const modifierPath = NormalizeUtilityPath(relationPath || base);
        if (!modifierPath) return null;
        const weight = CjsAvatarRules.dependantWeight(modifier, relationWeight);
        if (!Number.isFinite(weight)) return null;
        return {
            modifierPath,
            targetName: base.slice(base.lastIndexOf("/") + 1),
            weight,
            explicitWeight: modifier.weight !== null && modifier.weight !== undefined
        };
    }

    /**
     * One `occludesModifiers` entry as a utility-shape occlusion. A weighted entry sets the named morph to that weight
     * while its item is worn; one that states no weight suppresses it (weight null). Moved from
     * `CjsCharacterAppearanceResolver.decodeUtilityOcclusion` (`CjsCharacterAppearanceResolver.js:107-113`).
     * @param {{ path: string, weight: ?number }} modifier The entry, as the character format reads it.
     * @param {string} [relationPath=""] A typed relation's modifier path; when not empty it wins over the entry's path.
     * @returns {{modifierPath: string, targetName: string, weight: ?number}|null} The lower-case normalized path, the
     *   morph's name as authored and the weight it sets (null for none); null when not a utility shape.
     */
    static decodeUtilityOcclusion(modifier, relationPath = "")
    {
        const base = modifier.path;
        const weight = modifier.weight === undefined ? null : modifier.weight;
        const modifierPath = NormalizeUtilityPath(relationPath || base);
        return modifierPath ? { modifierPath, targetName: base.slice(base.lastIndexOf("/") + 1), weight } : null;
    }

    /**
     * Applies the utility-shape rule to the active selections' requests and occlusions, grouped by path in
     * first-request order, then the paths only a weighted occlusion names. A weighted occlusion sets its morph to its
     * weight while its item is worn, exactly as authored: the path retains that setting, as `{ modifierPath,
     * targetName, weight, owner }`, and every request of it is suppressed. Otherwise a request is suppressed by any
     * unweighted occlusion of its path, unless that occlusion's `protectedOwner` is the request's owner, and requests
     * left with differing weights are a conflict and request nothing; otherwise all are retained. Moved from
     * `CjsCharacterAppearanceResolver.resolveUtilityShapes` (`CjsCharacterAppearanceResolver.js:139-188`).
     * @param {{modifierPath: string, weight: number, owner: any}[]} requests Decoded requests, each with its owner.
     * @param {{modifierPath: string, targetName: string, weight: ?number, protectedOwner: any, owner?: any}[]} occlusions
     *   Decoded occlusions; `protectedOwner` is null when none, `owner` the item that sets a weight.
     * @param {?(owner: any) => ?number} [layer=null] Each owner's layer. When worn items set one morph to different
     *   weights, the one in the highest layer wins. Ours, provisional: no metadata orders two weighted settings of one morph.
     * @returns {{modifierPath: string, suppressed: object[], retained: object[], conflict: boolean}[]} One record per path.
     * @throws {Error} For worn items setting one morph to different weights when no single highest layer holds one.
     */
    static resolveUtilityShapes(requests, occlusions, layer = null)
    {
        const grouped = new Map();

        for (const request of requests)
        {
            if (!grouped.has(request.modifierPath)) grouped.set(request.modifierPath, []);
            grouped.get(request.modifierPath).push(request);
        }
        for (const occlusion of occlusions)
        {
            if (occlusion.weight !== null && occlusion.weight !== undefined && !grouped.has(occlusion.modifierPath)) grouped.set(occlusion.modifierPath, []);
        }

        const result = [];
        for (const [ modifierPath, values ] of grouped)
        {
            const matchingOcclusions = occlusions.filter(value =>
                value.modifierPath === modifierPath);
            let settings = matchingOcclusions.filter(value => value.weight !== null && value.weight !== undefined);
            if (settings.length)
            {
                if (layer !== null && new Set(settings.map(value => value.weight)).size > 1)
                {
                    const ranks = settings.map(value => layer(value.owner));
                    if (ranks.every(rank => typeof rank === "number"))
                    {
                        const top = Math.max(...ranks);
                        settings = settings.filter((value, index) => ranks[index] === top);
                    }
                }
                if (new Set(settings.map(value => value.weight)).size > 1)
                    throw new Error("No paper doll rule for " + modifierPath + " set to " + settings.map(value => value.weight).join(" and ") + " at once");
                const { targetName, weight, owner = null } = settings[0];
                result.push({ modifierPath, suppressed: [ ...values ], retained: [ { modifierPath, targetName, weight, owner } ], conflict: false });
                continue;
            }
            const suppressed = [];
            const retained = [];

            for (const value of values)
            {
                if (matchingOcclusions.some(occlusion =>
                    occlusion.protectedOwner === null
                    || occlusion.protectedOwner !== value.owner)) suppressed.push(value);
                else retained.push(value);
            }

            result.push({ modifierPath, suppressed, retained, conflict: new Set(retained.map(value => value.weight)).size > 1 });
        }
        return result;
    }

}

/**
 * Whether the suppression graph holds a path from `owner` to `target`. Moved from `CjsCharacterAppearanceResolver.js:192-208`.
 * @param {Map<any, {owner: any}[]>} suppressions Edges by target.
 * @param {any} owner The start.
 * @param {any} target The end.
 * @param {Set<any>} [visited] The nodes walked.
 * @returns {boolean}
 */
function HasSuppressionPath(suppressions, owner, target, visited = new Set())
{
    if (visited.has(owner)) return false;
    visited.add(owner);
    for (const [ candidate, owners ] of suppressions)
    {
        if (!owners.some(value => value.owner === owner)) continue;
        if (candidate === target
            || HasSuppressionPath(suppressions, candidate, target, visited))
        {
            return true;
        }
    }
    return false;
}

/**
 * Whether two selections lie on one suppression cycle. Moved from `CjsCharacterAppearanceResolver.js:210-214`.
 * @param {Map<any, {owner: any}[]>} suppressions Edges by target.
 * @param {any} left One selection.
 * @param {any} right The other.
 * @returns {boolean}
 */
function ShareSuppressionCycle(suppressions, left, right)
{
    return HasSuppressionPath(suppressions, left, right)
        && HasSuppressionPath(suppressions, right, left);
}

/**
 * A utility shape's path, lower-case and normalized; null when it is not below `utilityshapes/` or names an empty, `.`
 * or `..` segment. Moved from `CjsCharacterAppearanceResolver.js:216-228`.
 * @param {string} value The path.
 * @returns {string|null}
 */
function NormalizeUtilityPath(value)
{
    const result = String(value ?? "")
        .replaceAll("\\", "/")
        .replace(/^\/+|\/+$/gu, "")
        .toLowerCase();

    if (!result.startsWith("utilityshapes/")
        || result.split("/").some(segment => !segment || segment === "." || segment === ".."))
    {
        return null;
    }

    return result;
}
