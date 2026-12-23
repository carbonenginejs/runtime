import * as CcpLog from "#logging";

/**
 * @typedef {import("./CjsAvatarDefinition.js").CjsAvatarDefinition} CjsAvatarDefinition
 * @typedef {import("./CjsAvatarPart.js").CjsAvatarPart} CjsAvatarPart
 * @typedef {import("./data/CjsAvatarDataGeneric.js").CjsAvatarDataGeneric} CjsAvatarDataGeneric
 * @typedef {import("./data/CjsAvatarDataPartType.js").CjsAvatarDataPartType} CjsAvatarDataPartType
 * @typedef {import("./data/CjsAvatarDataMgr.js").CjsAvatarPartMetadata} CjsAvatarPartMetadata
 * @typedef {import("./data/CjsAvatarDataMgr.js").CjsAvatarModifier} CjsAvatarModifier
 * @typedef {import("./data/CjsAvatarDataMgr.js").CjsAvatarOptionFolder} CjsAvatarOptionFolder
 * @typedef {import("./data/CjsAvatarDataMgr.js").CjsAvatarBodyCarrier} CjsAvatarBodyCarrier
 */

/**
 * One item's covers: the category paths it covers (each a part type's `partCategory`), and whether it is exempt from
 * another item's cover.
 * @typedef {{ covers: string[], except: boolean }} CjsAvatarCoverData
 */

/**
 * What the avatar factory read from the catalogue for one definition, for `CjsAvatarRules.apply`: the catalogue's own
 * generic and part types, and copies of the rest, which the rules read and never change.
 * @typedef {Object} CjsAvatarRulesData
 * @property {CjsAvatarDataGeneric} generic The facts that span part types: the sexes, bake order, exclusive groups,
 *   mesh dependants and body carriers.
 * @property {Map<string, CjsAvatarDataPartType>} partTypes Every part type's rules, by name, in the catalogue's order.
 * @property {Map<string, ?CjsAvatarOptionFolder>} options Where each part's option is, by part type name, for every
 *   part that names one except the archetype (`CjsAvatarDataMgr.GetOptionFolderData`); null for a `.type` option the
 *   catalogue holds no `.type` for.
 * @property {Map<string, ?CjsAvatarPartMetadata>} metadata Every folder the rules read that the catalogue holds, by its
 *   `res:` path, with its metadata decoded (`CjsAvatarDataMgr.GetPartMetadataData`), or null for a folder without one:
 *   each option's part folder and variation folder, each dependant's folder and variation folder, and each body
 *   carrier's folder.
 * @property {CjsAvatarBodyCarrier[]} carriers The sex's body carriers (`CjsAvatarDataMgr.GetBodyCarrierData`).
 * @property {CjsAvatarModifier[]} recipeShapes The definition's kept recipe entries (`CjsAvatarDefinition.modifiers`)
 *   below the utility-shape folder, decoded (`CjsAvatarDataMgr.decodeModifier`): fitting requests at their weight.
 * @property {Array<{ owner: string, carrier: string, share: number }>} copies How much a part's model or a garment
 *   body piece's copies a nude carrier's, for each pair the catalogue measured (`CjsAvatarDataMgr.GetMeshCopyData`): the
 *   part type or the body piece's path, the carrier's path and the share (`carrierCopied`, `carrierReplaced`).
 * @property {string} browCarrier The foundation's brow carrier's part folder below the root
 *   (`CjsAvatarDataMgr.GetBrowCarrierData`), which a drawn part's occludes can name (`foundationShown`).
 * @property {Map<string, CjsAvatarCoverData>} covers The covers of each part's option, by part type name: the
 *   categories it covers and whether it is exempt from another's cover (`coveredParts`). A part without an entry
 *   covers nothing and is not exempt. The factory gives none today: nothing it reads holds an item's covers.
 */

/**
 * One option's facts, read from the catalogue's records: what it occludes and brings with it.
 * @typedef {Object} CjsAvatarOptionFacts
 * @property {string} path The option's item folder below the sex's root.
 * @property {string} part The part folder its `.type` names below the root, or the item folder.
 * @property {string} variation Its variation, or "".
 * @property {string[]} folders The folders its metadata is read from, the variation's first (`res:` paths).
 * @property {string[]} occludes What it occludes: its own `occludesModifiers` and its dependants', cut to paths.
 * @property {string[]} ownOccludes Its own `occludesModifiers`, cut to paths.
 * @property {string[]} dependantOwnOccludes Its dependants' own folders' `occludesModifiers`, cut to paths, each once
 *   (`dependantPart`): with `ownOccludes`, what it hides of the dependant meshes (`meshDependantStates`).
 * @property {string[]} dependants Its `dependantModifiers` outside the utility shapes, cut to paths.
 * @property {{ utility: { requests: object[], occlusions: object[] }, promoted: { dependants: object[],
 *   withoutMetadata: string[] } }} fitting Its own utility shapes, and its dependants' shapes.
 */

/**
 * One body carrier, as the rules show it: the catalogue's carrier (`CjsAvatarBodyCarrier`: its folder below the root,
 * its category, whether it is a garment's own body piece, what it occludes, its utility shapes), and whether it is shown.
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
 * @property {{ path: string, shown: boolean }} head The foundation's generic head (the sex's `genericHead`), shown or
 *   not (`foundationShown`).
 * @property {{ path: string, shown: boolean }} brow The foundation's brow carrier, shown or not (`foundationShown`).
 * @property {Array<{ path: string, owner: string, diffuseOwner: string, shown: boolean, state: number }>} dependants
 *   Each drawn dependant mesh's state.
 * @property {{ weights: Object<string, number> }} fitting The fitting weights, by lower-case morph target name.
 */


/**
 * The paper doll rules: applies the part-type rules to a definition. Exclusive parts, held parts, item covers,
 * suppression, body carrier visibility, dependant meshes and fitting weights (tucks among them). Synchronous, no
 * geometry; the rules themselves are data and this class holds none. Called by the avatar factory with what it read
 * from the catalogue. The rules compute: they never change the definition. A part the exclusive groups or a cover
 * leave out stays as it is in the definition; switching it off is the controller's when the user puts on the part
 * that excludes it.
 *
 * The rules read the catalogue's records handed in. Where an option is and the body carriers come from the
 * catalogue's doors (`GetOptionFolderData`, `GetBodyCarrierData`), and the catalogue decodes every metadata entry
 * (`decodeModifier`): the rules parse no content path.
 *
 * No Carbon class: the client's paper doll is Python. Ours.
 */
export class CjsAvatarRules
{

    /** The class's registered name; never `Function.name`. The rules are statics, not on the graph. */
    static className = "CjsAvatarRules";

    /**
     * Runs the rules over a definition once: the effective outfit (exclusive groups, then held parts, then the items'
     * covers), the suppression walk, the body carriers shown, the foundation's generic head and brow carrier shown, the
     * dependant meshes drawn and the fitting weights. The worn parts are the fitting items, then the shown carriers.
     * A failed part (`excluded`) is left out of the effective outfit: it is suppressed, occludes nothing and fits
     * nothing.
     * @param {CjsAvatarDefinition} definition The definition; not changed.
     * @param {CjsAvatarRulesData} data What the avatar factory read from the catalogue for it.
     * @param {string[]} [excluded] The part types whose parts failed to build.
     * @returns {CjsAvatarRulesResult}
     */
    static apply(definition, data, excluded = [])
    {
        const { generic } = data;
        const sex = generic.sexes.find(value => value.name === definition.sex);
        const state = CjsAvatarRules.readState(definition, data, sex.root);

        // The effective outfit; the definition keeps its own switches.
        const groups = generic.exclusiveParts.map(group => group.members.map(member => member.str));
        for (const name of CjsAvatarRules.exclusiveParts(state, groups, excluded)) state.enabled.set(name, false);
        for (const name of CjsAvatarRules.heldParts(state, excluded)) state.enabled.set(name, true);
        for (const name of CjsAvatarRules.coveredParts(state, data.covers, generic.coverExcept, excluded)) state.enabled.set(name, false);

        const { suppressed, cyclic } = CjsAvatarRules.suppress(state, excluded);
        const worn = CjsAvatarRules._Worn(state, excluded).map(item => item.name);
        const parts = worn.filter(name => !suppressed.includes(name));

        // Every worn part is a fitting item, suppressed or not, with the shapes of every dependant it lists. A part still
        // drawn hides dependant meshes by its own occludes and its dependants' own folders' occludes.
        const meshOccludes = parts.map(name => [ ...state.resolved.get(name).ownOccludes, ...state.resolved.get(name).dependantOwnOccludes ]);
        const items = worn.map(name => CjsAvatarRules.createGarmentFittingItem(name, state.partTypes.get(name).partCategory, state.resolved.get(name)));

        // Only the parts still drawn hide body carriers, by what they fill or occlude or by a copy of the carrier's mesh,
        // and the garments' body pieces they show replace a nude carrier they copy whole; each shown carrier is a
        // fitting item too. A part switched off or suppressed covers nothing, so it hides nothing.
        const drawn = items.filter(item => !suppressed.includes(item.owner));
        const pieces = data.carriers.filter(carrier => carrier.garment && CjsAvatarRules.carrierShown(carrier, drawn)).map(carrier => carrier.path);
        const carriers = [];
        for (const carrier of data.carriers)
        {
            const shown = CjsAvatarRules.carrierShown(carrier, drawn) && !CjsAvatarRules.carrierCopied(carrier, drawn, data.copies, generic.meshCopyShare)
                && !CjsAvatarRules.carrierReplaced(carrier, pieces, data.copies, generic.meshReplaceShare);
            carriers.push({ ...carrier, shown });
            if (shown) items.push(CjsAvatarRules.createFittingItem(carrier.part, carrier.category, carrier));
        }

        // The foundation's own models: the generic head, and the brow carrier while a worn part dresses it.
        const head = { path: sex.genericHead, shown: CjsAvatarRules.foundationShown(sex.genericHead, drawn) };
        const dressed = parts.some(name => state.partTypes.get(name).carrier);
        const brow = { path: data.browCarrier, shown: dressed && CjsAvatarRules.foundationShown(data.browCarrier, drawn) };

        const fitting = CjsAvatarRules.fitting(items, data.recipeShapes);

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
        const dependants = CjsAvatarRules.meshDependantStates(generic.meshDependants, value, new Set(suppressed), dependantsOf, meshOccludes);

        return { parts, suppressed, cyclic, carriers, head, brow, dependants, fitting };
    }

    /**
     * The outfit as the definition states it: each paper doll part type the definition has a part for (the archetype
     * is the foundation, not a worn part), its switch, and its option's facts (`optionPart`). An option the catalogue
     * holds no `.type` for is logged and left unresolved, so it is not walked.
     * @param {CjsAvatarDefinition} definition The definition.
     * @param {CjsAvatarRulesData} data The catalogue's records.
     * @param {string} root The sex's paper doll root.
     * @returns {CjsAvatarRulesState}
     * @throws {Error} For an option whose metadata holds an entry no rule reads (`decodeModifiers`).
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

            const facts = CjsAvatarRules.optionPart(root, partType, part, data);
            if (facts !== null) resolved.set(name, facts);
            else CcpLog.CCP_LOGWARN("Avatar rules: %s's option %s is not in the catalogue", name, CjsAvatarRules.optionKey(part));
        }
        return { names, parts, enabled, resolved, partTypes: data.partTypes };
    }

    /**
     * Whether a part names an option: a chosen option, or a folder a recipe names.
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
     * One option's facts from the catalogue's records: where it is
     * (`CjsAvatarDataMgr.GetOptionFolderData`, handed in); the folders its metadata is read from, the variation's own
     * first where it has one; that metadata decoded
     * (`decodeModifiers`); and its dependants' metadata (`dependantPart`), which adds what they occlude and the shapes
     * they bring. Null when the
     * catalogue holds no `.type` for it.
     * @param {string} root The sex's paper doll root.
     * @param {CjsAvatarDataPartType} partType The part type's rules.
     * @param {CjsAvatarPart} part The part, with an option (`hasOption`).
     * @param {CjsAvatarRulesData} data The catalogue's records.
     * @returns {CjsAvatarOptionFacts|null}
     * @throws {Error} For a metadata entry no rule reads (`decodeModifiers`).
     */
    static optionPart(root, partType, part, data)
    {
        const where = data.options.get(partType.name);
        if (where === null) return null;
        const { path, base, variation } = where;

        // A variation without its own folder (v0) is the part's folder itself.
        const own = base + "/" + variation;
        const folders = variation !== "" && data.metadata.has(own) ? [ own, base ] : [ base ];
        const metadata = CjsAvatarRules._FirstMetadata(data, folders);
        const decoded = metadata
            ? CjsAvatarRules.decodeModifiers(metadata)
            : { occludes: [], dependants: [], shapes: { requests: [], occlusions: [] } };

        // A part type whose occlusionSource is "base" occludes what its base folder's metadata states, not the variation's.
        if (partType.occlusionSource === "base")
        {
            const own = CjsAvatarRules._FirstMetadata(data, [ base ]);
            decoded.occludes = own === null ? [] : CjsAvatarRules.decodeModifiers(own).occludes;
        }

        // The option occludes what its dependants' metadata occludes as well (dependantOccludes). Its dependants are the
        // entries that are not utility shapes (`decodeModifiers`).
        const dependantParts = decoded.dependants.map(dependant => CjsAvatarRules.dependantPart(root, dependant, variation, data));
        const occludes = [ ...new Set([ ...decoded.occludes, ...CjsAvatarRules.dependantOccludes(dependantParts.filter(Boolean)) ]) ];
        const dependantOwnOccludes = [ ...new Set(dependantParts.filter(Boolean).flatMap(record => record.ownOccludes)) ];
        const promoted = { dependants: [], withoutMetadata: [] };
        decoded.dependants.forEach((dependant, index) =>
        {
            const record = dependantParts[index];
            if (record) promoted.dependants.push({ path: record.path, ...CjsAvatarRules.dependantShapes([ record ]) });
            else promoted.withoutMetadata.push(root + dependant + "/");
        });

        return {
            path, part: where.part, variation, folders, occludes, ownOccludes: decoded.occludes, dependantOwnOccludes,
            dependants: decoded.dependants, fitting: { utility: decoded.shapes, promoted }
        };
    }

    /**
     * A dependant's metadata, decoded: its folder's version for the owner's variation where that folder has one, else
     * its own; null where neither holds one. `occludes` is that metadata's, what its owner suppresses (`suppress`).
     * Its utility shapes are its own folder's, and so is `ownOccludes`, what it hides of the dependant meshes
     * (`meshDependantStates`). Read from the catalogue's records.
     * @adapted the shapes and the occludes that hide dependant meshes are the own folder's, never the version's: the client's character-select output applies the own folder's.
     *   All 24 character-select `blendshapes.yaml` with a recipe agree: Civire female
     *   wears `pantscf01` v1, and the client applies `waisttucking/standard`'s tuck occlusions, not `v1`'s hip pinches;
     *   `waisttucking/standard/v1` occludes `dependants/drape`, and the client still draws the drape. The version's
     *   occludes are kept for the suppression walk (`rules.test.js`), where no client output tells the two apart.
     * @param {string} root The sex's paper doll root.
     * @param {string} path The dependant's modifier path as the catalogue decodes it, lower-case
     *   (`accessories/masks/mask_big_f`; `CjsAvatarDataMgr.decodeModifier`).
     * @param {string} variation The owner's variation (`v6`), or "".
     * @param {CjsAvatarRulesData} data The catalogue's records.
     * @returns {{ path: string, metadataPath: string, occludes: string[], ownOccludes: string[], dependants: string[],
     *   shapes: object }|null} The own folder's lists are empty where only the version holds a metadata file.
     * @throws {Error} For an entry no rule reads (`decodeModifiers`).
     */
    static dependantPart(root, path, variation, data)
    {
        const folder = root + path;
        const metadata = CjsAvatarRules._FirstMetadata(data, variation ? [ folder + "/" + variation, folder ] : [ folder ]);
        if (metadata === null) return null;

        // The version's occludes; the own folder's occludes and shapes.
        const own = CjsAvatarRules._FirstMetadata(data, [ folder ]);
        const decodedOwn = own === null ? { occludes: [], shapes: { requests: [], occlusions: [] } } : CjsAvatarRules.decodeModifiers(own, path);
        return { path, metadataPath: metadata.metadataPath, ...CjsAvatarRules.decodeModifiers(metadata, path), ownOccludes: decodedOwn.occludes, shapes: decodedOwn.shapes };
    }

    /**
     * The metadata of the first folder that holds one, among the catalogue's records; null when none does.
     * @param {CjsAvatarRulesData} data The catalogue's records.
     * @param {string[]} folders The folders' `res:` paths, most specific first.
     * @returns {CjsAvatarPartMetadata|null} The decoded `metadata.yaml`.
     */
    static _FirstMetadata(data, folders)
    {
        for (const folder of folders)
        {
            const metadata = data.metadata.get(folder);
            if (metadata !== undefined && metadata !== null) return metadata;
        }
        return null;
    }

    /**
     * The parts the exclusive groups leave out: at most one part of each group is worn (on with an option); when two
     * are, the later part in the group stays and the others are returned. The caller leaves them out of the outfit.
     * @adapted the rules never change the definition and hold no state: the parts are returned, not switched off, and
     *   with no earlier state the later part stays, as before for a restored character. The part switched on last
     *   staying is the controller's: it switches the other off when the user puts one on.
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
     * Its part's option is listed when the catalogue read its facts.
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
     * The parts the items' covers leave out: while a part is worn and drawn (on, resolved, and not suppressed:
     * `suppress` over the parts as they are), every other worn part whose category (`partCategory`) is one its option
     * covers is left out, unless its own option is exempt (`except`). A part type whose category is in the generic's
     * `coverExcept` neither covers nor is exempt: its items' cover data applies nothing. The caller leaves them out of
     * the outfit; the definition keeps its switches, so taking the covering part off wears the other again. The covers
     * walk as suppression does (`resolveSuppressions`): from the roots, so a part another covers covers nothing itself,
     * and a cycle stays worn. Decided once, after the held parts, so covering and holding do not loop: a held part a
     * covered part occluded stays off.
     *
     * Ours: the client's paper doll is Python. The covers are data the caller gives, per item: the female space suit
     * bottom covers `topmiddle`, which its metadata does not occlude, and a top worn under it clips through.
     * @param {CjsAvatarRulesState} state The outfit.
     * @param {Map<string, CjsAvatarCoverData>} covers Each part's option's covers, by part type name
     *   (`CjsAvatarRulesData.covers`).
     * @param {string[]} except The categories whose items' cover data applies nothing
     *   (`CjsAvatarDataGeneric.coverExcept`).
     * @param {string[]} [excluded] Failed optional parts.
     * @returns {string[]} The parts left out, in the outfit's order.
     */
    static coveredParts(state, covers, except, excluded = [])
    {
        const { suppressed } = CjsAvatarRules.suppress(state, excluded);
        const drawn = CjsAvatarRules._Worn(state, excluded).filter(item => !suppressed.includes(item.name));
        const applies = name => covers.has(name) && !except.includes(state.partTypes.get(name).partCategory);
        const edges = new Map();
        for (const target of drawn)
        {
            if (applies(target.name) && covers.get(target.name).except) continue;
            for (const by of drawn)
            {
                if (by === target || !applies(by.name) || !covers.get(by.name).covers.includes(target.category)) continue;
                if (!edges.has(target)) edges.set(target, []);
                edges.get(target).push({ owner: by, rules: new Set([ "covers" ]) });
            }
        }
        const { applied } = CjsAvatarRules.resolveSuppressions(drawn, edges);
        return drawn.filter(item => applied.has(item)).map(item => item.name);
    }

    /**
     * The worn parts (on, with an option, resolved): each one's name, category, path (its option's item folder) and
     * what it occludes. The category is the part type's (`partCategory`).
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
     * above.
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
     * (`accessories/browbase` covers `accessories/browbase/browbase_01`).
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
     * a cycle stays active. A suppressed part leaves every target's bake.
     * @param {CjsAvatarRulesState} state The outfit.
     * @param {string[]} [excluded] Failed optional parts omitted from the effective outfit.
     * @returns {{ suppressed: string[], cyclic: string[] }} The suppressed parts and the parts a cycle kept active.
     */
    static suppress(state, excluded = [])
    {
        const worn = CjsAvatarRules._Worn(state, excluded);
        const edges = new Map();
        for (const target of worn)
        {
            for (const by of worn)
            {
                if (by === target || !CjsAvatarRules._Occludes(by, target)) continue;
                if (!edges.has(target)) edges.set(target, []);
                edges.get(target).push({ owner: by, rules: new Set([ "occludesModifiers" ]) });
            }
        }
        const { cyclic, applied } = CjsAvatarRules.resolveSuppressions(worn, edges);
        return { suppressed: [ ...new Set([ ...excluded, ...[ ...applied.keys() ].map(item => item.name) ]) ].sort(), cyclic: cyclic.map(item => item.name) };
    }

    /**
     * Walks the selections' suppression graph: an edge says `owner` suppresses `target`. A selection on a cycle stays
     * active. Otherwise suppression runs from the roots (active selections no active selection suppresses, outside a
     * shared cycle), so a suppressed selection's own edges stop applying: if A suppresses B and B suppresses C, C stays
     * active.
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
     * sleeves); and a garment's own body piece only while a worn item names it among its dependants.
     * @param {{ part: string, category: string, path: string, garment: boolean }} carrier The carrier: its lower-case
     *   part path, its category and the path occlusions are matched against.
     * @param {Array<{ category: string, occludes: string[], dependants: string[] }>} worn The worn items still drawn,
     *   their paths lower-case as the catalogue decodes them.
     * @returns {boolean} Whether it is shown.
     */
    static carrierShown(carrier, worn)
    {
        if (carrier.garment && !worn.some(item => item.dependants.includes(carrier.part))) return false;
        return !worn.some(item => item.category === carrier.category
            || item.occludes.some(target => target === carrier.category || CjsAvatarRules.occludes([ target ], carrier.path)));
    }

    /**
     * Whether a nude body carrier is replaced by a worn part that carries its own copy of the carrier's mesh: the part's
     * model has a mesh of a carrier mesh's name with at least the generic's `meshCopyShare` of its bind-pose vertices on
     * it (a bottom's reshaped `LegsShape`; `CjsAvatarDataMgr.LoadMeshCopyData`). A replaced carrier is not worn: not
     * drawn and not a fitting item. A garment's own body piece is never replaced.
     *
     * Ours: the client's paper doll is Python. Its 24 clothed character-select bakes draw no `legs_nude` mesh under any
     * trousers and count none of its utility shapes (fitting-oracle.test.js); seven female trousers families and both
     * skirts do not occlude `bottominner` (they list `bottomunderwear` twice) and carry a `LegsShape` copy instead.
     * @param {{ path: string, garment: boolean }} carrier The carrier.
     * @param {Array<{ owner: string }>} worn The worn items still drawn.
     * @param {Array<{ owner: string, carrier: string, share: number }>} copies The measured copies
     *   (`CjsAvatarRulesData.copies`).
     * @param {number} share The generic's `meshCopyShare`.
     * @returns {boolean}
     */
    static carrierCopied(carrier, worn, copies, share)
    {
        if (carrier.garment) return false;
        return copies.some(copy => copy.carrier === carrier.path && copy.share >= share && worn.some(item => item.owner === copy.owner));
    }

    /**
     * Whether a nude body carrier is replaced whole by a shown garment body piece: the piece's model has a mesh of a
     * carrier mesh's name with at least the generic's `meshReplaceShare` of its bind-pose vertices on it, as the carrier
     * was cut down to make it (the female collar's `Torso4Shape` is `torso_nude`'s, every vertex). A replaced carrier
     * is not worn: not drawn and not a fitting item, as a copied one (`carrierCopied`).
     *
     * Ours: the client's paper doll is Python. The paper doll this replaces hid the whole carrier while the piece showed
     * (`meshReplacesWhole`, every vertex), and still counted it in the fitting. No client bake wears the female collar,
     * so the fitting follows the copy rule's evidence.
     * @param {{ path: string, garment: boolean }} carrier The carrier.
     * @param {string[]} pieces The shown body pieces' paths (`carrierShown`).
     * @param {Array<{ owner: string, carrier: string, share: number }>} copies The measured copies; a body piece's owner
     *   is its path (`CjsAvatarRulesData.copies`).
     * @param {number} share The generic's `meshReplaceShare`.
     * @returns {boolean}
     */
    static carrierReplaced(carrier, pieces, copies, share)
    {
        if (carrier.garment) return false;
        return copies.some(copy => copy.carrier === carrier.path && copy.share >= share && pieces.includes(copy.owner));
    }

    /**
     * Whether one of the foundation's own models is shown: no worn part still drawn occludes its part folder or a
     * folder above it (`occludes`). `outer/vanguardf01` occludes `head`, so its hood's face piece replaces the generic
     * head `head/head_generic`; a face paint occludes `accessories/browbase`, the brow carrier's folder.
     *
     * Ours: the client's paper doll is Python. The paper doll this replaces hid every mesh of the generic head while an
     * active part occluded its path (`headOccluded`), and its brow carrier while one occluded the carrier's.
     * @param {string} path The model's part folder below the root; "" is never occluded.
     * @param {Array<{ occludes: string[] }>} worn The worn items still drawn.
     * @returns {boolean}
     */
    static foundationShown(path, worn)
    {
        return !worn.some(item => CjsAvatarRules.occludes(item.occludes, path));
    }

    /**
     * Each drawn dependant mesh's state for one build, by the generic's entries: shown while its owner is worn with an
     * option, not suppressed, its option lists the dependant, and no worn, unsuppressed part's list removes it
     * (`dependantMeshShown`); its diffuse supplier must also be worn and unsuppressed. An empty diffuseOwner uses the
     * requesting owner. Its version is the owner's state member while shown, or 0 without a state member. A part's
     * list is its own occludes with its dependants' own folders' occludes, so a dependant's metadata can hide a mesh
     * its own owner lists (trousers' waist tuck occludes the tuck mesh they list).
     *
     * Ours: the client's paper doll is Python. No character-select bake draws `dependants/tuck/basic`; the female bakes
     * whose trousers list it under a draped shirt list `waisttucking/standard` too, whose own folder occludes it, and no
     * worn part's own occludes name it.
     * @param {Array<{ path: string, owner: string, diffuseOwner: string, state: string }>} entries The generic's entries.
     * @param {object} value Each owner's option while worn (`value[owner].option`) and its state member.
     * @param {Set<string>} suppressed The suppressed parts (`suppress`).
     * @param {(member: string, option: string) => string[]} dependantsOf The worn option's dependants.
     * @param {string[][]} occludes Each worn, unsuppressed part's own occludes with its dependants' own folders'
     *   (`CjsAvatarOptionFacts.ownOccludes`, `dependantOwnOccludes`; `dependantMeshShown`).
     * @returns {Array<{ path: string, owner: string, diffuseOwner: string, shown: boolean, state: number }>} One per entry, in order.
     */
    static meshDependantStates(entries, value, suppressed, dependantsOf, occludes)
    {
        return entries.map(entry =>
        {
            const owner = value[entry.owner];
            const diffuseOwner = entry.diffuseOwner || entry.owner;
            const diffuse = value[diffuseOwner];
            const shown = owner.option !== "" && !suppressed.has(entry.owner) && dependantsOf(entry.owner, owner.option).includes(entry.path)
                && diffuse.option !== "" && !suppressed.has(diffuseOwner)
                && CjsAvatarRules.dependantMeshShown(entry.path, occludes);
            return { path: entry.path, owner: entry.owner, diffuseOwner, shown, state: shown && entry.state ? owner[entry.state] : 0 };
        });
    }

    /**
     * The utility shapes a worn part's dependants add to its fitting (the tuck rule): every dependant's utility-shape
     * requests and its occlusions.
     * @param {object[]} dependants The dependants, decoded.
     * @param {{ requests: object[], occlusions: object[] }} dependants[].shapes Each dependant's utility-shape requests
     *   and occlusions.
     * @returns {{ requests: object[], occlusions: object[] }} The shapes to add.
     */
    static dependantShapes(dependants)
    {
        return { requests: dependants.flatMap(dependant => dependant.shapes.requests), occlusions: dependants.flatMap(dependant => dependant.shapes.occlusions) };
    }

    /**
     * What a worn part's dependants occlude, for the suppression walk: every entry of each dependant's
     * `occludesModifiers` outside the utility shapes, cut to its path; the owner occludes them as if it stated them.
     * @param {Array<{ occludes: string[] }>} dependants The dependants, decoded.
     * @returns {string[]} The occluded paths, each once, in order.
     */
    static dependantOccludes(dependants)
    {
        return [ ...new Set(dependants.flatMap(dependant => dependant.occludes)) ];
    }

    /**
     * Which of a worn part's dependants draw (`dependantMeshShown`): those no worn, unsuppressed part's list removes,
     * its own `occludesModifiers` with its dependants' own folders'. The fitting counts every listed dependant, drawn
     * or not.
     * @template {{ path: string }} T
     * @param {T[]} dependants The part's dependants, each with its lower-case modifier path.
     * @param {string[][]} occludes Each worn, unsuppressed part's own occludes with its dependants' own folders'.
     * @returns {T[]} The dependants no list removes, in order.
     */
    static shownDependants(dependants, occludes)
    {
        return dependants.filter(dependant => CjsAvatarRules.dependantMeshShown(dependant.path, occludes));
    }

    /**
     * Whether a dependant's mesh draws: no list names its path or a folder above it (`occludes`). Each list is a worn,
     * unsuppressed part's own `occludesModifiers` with its dependants' own folders' (never their versions';
     * `dependantPart`), so a part that is not drawn hides nothing.
     * @param {string} path The dependant's modifier path (`dependants/drape/standard`).
     * @param {string[][]} occludes Each worn, unsuppressed part's own occludes with its dependants' own folders'.
     * @returns {boolean} True while no list occludes it.
     */
    static dependantMeshShown(path, occludes)
    {
        return !occludes.some(list => CjsAvatarRules.occludes(list, path));
    }

    /**
     * Labels one worn item's own and promoted utility shapes for the fitting walk.
     * @adapted an occlusion carries no protected owner: every occlusion subtracts (`resolveUtilityShapes`).
     * @param {string} owner The wearing part type or carrier part.
     * @param {string} category The item's category.
     * @param {object} record The worn option or carrier.
     * @param {string} record.path Its folder below the sex's root.
     * @param {string[]} record.occludes What it occludes, cut to paths.
     * @param {{ requests: object[], occlusions: object[] }} record.utility Its own utility-shape requests and occlusions.
     * @param {?{ requests: object[], occlusions: object[] }} [promoted] The shapes of every dependant the item lists.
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
            occlusions: [ ...record.utility.occlusions, ...(promoted ? promoted.occlusions : []) ].map(occlusion => ({ ...occlusion, owner }))
        };
    }

    /**
     * One worn option's fitting item, with the shapes of every dependant it lists.
     * @adapted the category is handed in: the part type's.
     * @adapted every dependant, drawn or not, for the shown ones: the client's character-select output applies the shapes of an occluded dependant.
     *   Gallente female: `bootsgf01` occludes `dependants/boottucking`, and `pinchbootankleshape` is still 1 - 1 from it.
     * @param {string} member The wearing part type.
     * @param {string} category Its category (`partCategory`).
     * @param {CjsAvatarOptionFacts} option The worn option's facts.
     * @returns {object} The fitting item, with the option's dependant paths.
     */
    static createGarmentFittingItem(member, category, option)
    {
        const listed = option.fitting.promoted.dependants;
        const shapes = { requests: listed.flatMap(dependant => dependant.requests), occlusions: listed.flatMap(dependant => dependant.occlusions) };
        return { ...CjsAvatarRules.createFittingItem(member, category, { ...option, utility: option.fitting.utility }, shapes), dependants: option.dependants };
    }

    /**
     * The fitting of the worn items (every worn part, suppressed or not, and the shown body carriers) and the
     * definition's recipe shapes: the recipe's requests first, then each item's, resolved by `resolveUtilityShapes`.
     * @adapted a suppressed part still fits, and the recipe's utility-shape entries are requests: the client's character-select output applies both.
     *   Amarr female: `shirtaf01`, suppressed by `jacketaf01`, still gives its hip pinches 1 - 1; Intaki male
     *   has `pinchinnershape` 1, which only its recipe names. No layer orders anything: the weights add.
     * @param {Array<{ owner: string, requests: object[], occlusions: object[] }>} items The worn items.
     * @param {CjsAvatarModifier[]} recipeShapes The definition's recipe entries below the utility-shape folder, decoded.
     * @returns {{ weights: Object<string, number> }} The morph weights by lower-case target name.
     * @throws {Error} For a recipe entry that names no utility shape.
     */
    static fitting(items, recipeShapes)
    {
        const requests = recipeShapes.map(modifier =>
        {
            const request = CjsAvatarRules.decodeUtilityShape(modifier);
            if (request === null) throw new Error("No paper doll rule for the recipe entry " + modifier.path);
            return request;
        });
        for (const item of items) for (const request of item.requests) requests.push(request);

        const weights = {};
        for (const shape of CjsAvatarRules.resolveUtilityShapes(requests, items.flatMap(item => item.occlusions))) weights[shape.targetName] = shape.weight;
        return { weights };
    }

    /**
     * A part's or dependant's `metadata.yaml` lists, resolved: `occludes` and `dependants` are the entries that are not
     * utility shapes, cut to their paths; `shapes` the utility requests (`decodeUtilityShape`) and occlusions
     * (`decodeUtilityOcclusion`). A dependant's every `dependantModifiers` entry is a utility request (the tuck rule).
     * Every entry decodes or throws.
     * @adapted the catalogue decodes each entry once (`CjsAvatarDataMgr.decodeModifier`), so no path is read here; an
     *   error names the dependant by its whole path, not its first two folders.
     * @param {CjsAvatarPartMetadata} metadata The two lists, decoded, and the file they were read from, for errors.
     * @param {string} [dependant=""] The dependant's modifier path, or "" for a worn part.
     * @returns {{ occludes: string[], dependants: string[], shapes: { requests: object[], occlusions: object[] } }}
     * @throws {Error} For an entry no rule reads, naming the dependant, the entry and the file.
     */
    static decodeModifiers(metadata, dependant = "")
    {
        const cut = entries => [ ...new Set(entries.filter(entry => !entry.utility).map(entry => entry.path)) ];
        const missing = (list, entry) => new Error("No paper doll rule for the " + (dependant ? dependant + " " : "")
            + list + " entry " + entry.path + " (weight " + entry.weight + ") in " + metadata.metadataPath);
        const requests = [], occlusions = [];
        for (const entry of dependant ? metadata.dependantModifiers : metadata.dependantModifiers.filter(entry => entry.utility))
        {
            const request = CjsAvatarRules.decodeUtilityShape(entry);
            if (request === null) throw missing("dependantModifiers", entry);
            requests.push(request);
        }
        for (const entry of metadata.occludesModifiers.filter(entry => entry.utility))
        {
            const occlusion = CjsAvatarRules.decodeUtilityOcclusion(entry);
            if (occlusion === null) throw missing("occludesModifiers", entry);
            occlusions.push(occlusion);
        }
        return { occludes: cut(metadata.occludesModifiers), dependants: dependant ? [] : cut(metadata.dependantModifiers), shapes: { requests, occlusions } };
    }

    /**
     * A dependant modifier's weight: a typed relation's weight wins, then the modifier's (1 when its metadata states
     * none, `CjsCharacterModifier.weight`).
     * @param {{ weight: number }} modifier The modifier, as the catalogue reads it.
     * @param {?number} [relationWeight=null] A typed relation's weight.
     * @returns {number}
     */
    static dependantWeight(modifier, relationWeight = null)
    {
        if (relationWeight !== null) return relationWeight;
        return modifier.weight;
    }

    /**
     * One `dependantModifiers` entry as a utility-shape request: its weight (`dependantWeight`: zero and >1 allowed,
     * never clamped). An entry with no utility-shape path (`modifierPath`) is unresolved.
     * @adapted the entry comes decoded (`CjsAvatarDataMgr.decodeModifier`); a typed relation's path is not taken: no
     *   avatar caller has one, and it would need decoding here.
     * @param {CjsAvatarModifier} modifier The entry, decoded.
     * @param {number|null} [relationWeight=null] A typed relation's weight; it wins over the stated one.
     * @returns {{modifierPath: string, targetName: string, weight: number}|null}
     *   The lower-case normalized path, the morph target (the path's last segment, in lower case), and its weight; null
     *   when unresolved.
     */
    static decodeUtilityShape(modifier, relationWeight = null)
    {
        const modifierPath = modifier.modifierPath;
        if (!modifierPath) return null;
        const weight = CjsAvatarRules.dependantWeight(modifier, relationWeight);
        if (!Number.isFinite(weight)) return null;
        return {
            modifierPath,
            targetName: modifier.targetName,
            weight
        };
    }

    /**
     * One `occludesModifiers` entry as a utility-shape occlusion: it subtracts its weight from the named morph while its
     * item is worn, and one that states no weight subtracts 1 (`CjsCharacterModifier.weight`).
     * @adapted the entry comes decoded (`CjsAvatarDataMgr.decodeModifier`); a typed relation's path is not taken: no
     *   avatar caller has one, and it would need decoding here.
     * @param {CjsAvatarModifier} modifier The entry, decoded.
     * @returns {{modifierPath: string, targetName: string, weight: number}|null} The lower-case normalized path, the
     *   morph's name in lower case and the weight it subtracts; null when not a utility shape.
     */
    static decodeUtilityOcclusion(modifier)
    {
        const modifierPath = modifier.modifierPath;
        return modifierPath ? { modifierPath, targetName: modifier.targetName, weight: modifier.weight } : null;
    }

    /**
     * Applies the utility-shape rule: one morph per path some request names, in first-request order, at the highest
     * weight its requests ask for, less the weight of every occlusion of its path, in order (one that states no weight
     * subtracts 1). The result can be negative or above 1, and a path only occlusions name is not a morph.
     * @adapted the weights add, for "a weighted occlusion sets its weight, an unweighted one removes, differing requests conflict": the client's output adds.
     *   Highest request rather than last is our choice: no client output tells the two apart.
     *   The character-select `blendshapes.yaml` files hold `pinchhipsshape` 0.99 under the drape's `#0.01`,
     *   `tucklowshape` -0.38 for a `###0.62` request the waist tuck occludes, and `pinchtuckshape` -1 for two
     *   requests and two occlusions. No occlusion is protected, and no layer orders two of them.
     * @param {{modifierPath: string, targetName: string, weight: number}[]} requests Decoded requests.
     * @param {{modifierPath: string, weight: number}[]} occlusions Decoded occlusions.
     * @returns {{modifierPath: string, targetName: string, weight: number}[]} One record per requested path.
     */
    static resolveUtilityShapes(requests, occlusions)
    {
        // Each requested path once, at its highest request.
        const shapes = [], byPath = new Map();
        for (const request of requests)
        {
            const shape = byPath.get(request.modifierPath);
            if (shape === undefined)
            {
                const added = { modifierPath: request.modifierPath, targetName: request.targetName, weight: request.weight };
                byPath.set(request.modifierPath, added);
                shapes.push(added);
            }
            else if (request.weight > shape.weight) shape.weight = request.weight;
        }

        // Every occlusion of a requested path subtracts.
        for (const occlusion of occlusions)
        {
            const shape = byPath.get(occlusion.modifierPath);
            if (shape !== undefined) shape.weight -= occlusion.weight;
        }
        return shapes;
    }

}

/**
 * Whether the suppression graph holds a path from `owner` to `target`.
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
 * Whether two selections lie on one suppression cycle.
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
