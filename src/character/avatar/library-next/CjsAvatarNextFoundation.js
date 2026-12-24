import { CjsCharacterTextureRoles } from "../data/CjsCharacterTextureRoles.js";

/**
 * Resolves the existing naked-body foundation contract from the sex-owned library's materialized records.
 * Character foundation composition is the approved character extension; this reads no live catalogue or source index.
 * The result is computed data, never persisted configuration.
 */
export class CjsAvatarNextFoundation
{
    /** Stable identity for this non-graph helper. */
    static className = "CjsAvatarNextFoundation";

    /**
     * Resolves selected-quality maps, provenance, dependency edges and models after LoadFoundationData.
     * @param {CjsAvatarNextLibrary} library The library holding the shared rules.
     * @param {CjsAvatarNextLibrarySex} owner The selected sex owner.
     * @param {string} name The archetype's listed name.
     * @returns {Promise<object>} A detached, derived foundation. Missing or ambiguous content throws.
     */
    static async fetch(library, owner, name)
    {
        const archetype = await owner.archetype.Fetch(name), rules = library.generic.foundation, facts = owner.foundation;
        const id = archetype.folder, head = archetype.head, genericHead = facts.genericHead, body = facts.body;
        if (head === "" || !rules.requiredMaps.every(row =>
        {
            const rule = rules.maps.find(rule => rule.name === row.str);
            return CjsAvatarNextFoundation._candidates(archetype, rule).length === 1;
        })) throw new Error("Unknown foundation " + id);

        const records = new Map(), active = new Set();
        const collect = async folder =>
        {
            if (active.has(folder)) throw new Error("Cyclic authored foundation dependency " + folder);
            if (records.has(folder)) return;
            active.add(folder);
            const entry = owner.archetype.listing.find(row => row.item !== null && row.item.folder === folder);
            const item = folder === id ? archetype : entry === undefined ? await owner.parts.Fetch(folder) : await owner.archetype.Fetch(entry.name);
            const textures = {};
            for (const rule of rules.maps)
            {
                const candidates = CjsAvatarNextFoundation._candidates(item, rule);
                if (candidates.length > 1) throw new Error("Ambiguous foundation channel " + folder + " " + rule.name);
                if (candidates.length === 1) textures[rule.name] = candidates[0];
            }
            const dependencies = item.dependantParts.map(row => ({
                part: row.path, weight: row.weight === null ? 1 : row.weight.value, source: item.metadataResFilePath
            }));
            records.set(folder, { id: folder, metadataPath: item.metadataResFilePath, dependencies, textures, model: item.model === "" ? null : item.model });
            for (const edge of dependencies) await collect(edge.part);
            active.delete(folder);
        };
        for (const folder of [id, head, genericHead, body, ...facts.bodyFallbacks.map(row => row.value)]) await collect(folder);

        const visited = new Set(), dependencies = [];
        const visit = folder =>
        {
            if (visited.has(folder)) return;
            for (const edge of records.get(folder).dependencies)
            {
                if (!Number.isFinite(edge.weight) || edge.weight < 0) throw new TypeError("Invalid dependency weight");
                dependencies.push({ from: folder, to: edge.part, weight: edge.weight, source: edge.source });
                visit(edge.part);
            }
            visited.add(folder);
        };
        for (const folder of [id, head, genericHead, body]) visit(folder);
        if (!dependencies.some(edge => edge.from === head && edge.to === id)) throw new Error("Head does not declare the selected archetype");

        const fallbacks = Object.fromEntries(facts.bodyFallbacks.map(row => [row.name, row.value]));
        const bindings = {}, origins = {};
        for (const { name: region, value: channel } of rules.bindings)
        {
            const role = region + "." + channel;
            let part = id, path = records.get(id).textures[role];
            if (path === undefined)
            {
                part = fallbacks[role];
                path = part === undefined || !records.has(part) ? undefined : records.get(part).textures[role];
            }
            if (part === undefined || !visited.has(part) || path === undefined) throw new Error("Unresolved foundation channel: " + role);
            bindings[region] ??= {};
            origins[region] ??= {};
            bindings[region][channel] = path;
            origins[region][channel] = { part, fallback: part !== id };
        }
        const support = records.get(genericHead).textures, supportBindings = {};
        for (const { name: channel, value: role } of rules.supportMaps)
        {
            if (support[role] === undefined) throw new Error("Missing generic support channel: " + channel);
            supportBindings[channel] = support[role];
        }
        const models = Array.from(visited).filter(folder => records.get(folder).model !== null)
            .map(folder => ({ part: folder, path: records.get(folder).model }));
        for (const folder of [genericHead, body]) if (records.get(folder).model === null) throw new Error("Missing foundation model: " + folder);
        return {
            id, head, genericHead, genericHeadCategory: genericHead.slice(0, genericHead.lastIndexOf("/")),
            body, skeleton: facts.skeleton, fallbacks, parts: Array.from(records.values()),
            bindings, origins, supportBindings, models, dependencies
        };
    }

    /**
     * Selects a quality tier from the typed families; paths need not encode their declared role or tier.
     * @param {CjsAvatarNextPartDataItem} item The archetype or supporting record.
     * @param {CjsDataString} rule The shared region/channel and role suffix declaration.
     * @returns {string[]} Candidates at the first available tier; competing families remain visible.
     */
    static _candidates(item, rule)
    {
        const region = rule.name.slice(0, rule.name.indexOf(".")), role = rule.value.slice(rule.value.lastIndexOf("_") + 1);
        const maps = item.maps.filter(map => map.region === region && map.role === role);
        for (const tier of CjsCharacterTextureRoles.tierOrder())
        {
            const found = maps.flatMap(map => map.tiers.filter(row => row.tier === tier.replace(/^_/u, "")).map(row => row.path));
            if (found.length) return found;
        }
        return [];
    }
}
