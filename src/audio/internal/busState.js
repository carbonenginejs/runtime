function NormalizeIdentity(value)
{
    return String(value).trim().toLowerCase();
}

/**
 * Indexes an installed bus-state catalog by authored bus id and state alias.
 *
 * Each State is reachable under its lower-cased, trimmed `stateId` and
 * `state` name.
 *
 * @param {{buses?: Object<string, Array<object>>}|null|undefined} catalog Bus State catalog.
 * @returns {Map<string, Array<{group: string, groupId: *, syncType: number, effectiveSyncType: number, states: Map<string, object>}>>} Groups by bus id; empty without a catalog.
 */
export function indexBusStateCatalog(catalog)
{
    const result = new Map();

    if (!catalog) return result;
    for (const [ busId, groups ] of Object.entries(catalog.buses ?? {}))
    {
        result.set(String(busId), groups.map(group =>
        {
            const states = new Map();

            for (const state of group.states ?? [])
            {
                for (const alias of [ state.stateId, state.state ])
                {
                    states.set(NormalizeIdentity(alias), state);
                }
            }
            return {
                group: group.group,
                groupId: group.groupId,
                syncType: Number(group.syncType),
                effectiveSyncType: Number(group.effectiveSyncType),
                states,
            };
        }));
    }
    return result;
}

/**
 * Returns whether one dry bus ancestry authors a given Bus State property.
 *
 * @param {Map<string, Array<object>>|*} catalog Indexed bus State catalog; anything that is not a Map gives false.
 * @param {Iterable<string|number>|null|undefined} busPathIds Bus ids of the ancestry.
 * @param {string} property State property, such as `gainDb`, `pitchCents`, `lowPass` or `highPass`.
 * @returns {boolean} True when any State on the path has a finite value for the property.
 */
export function busStatePathUses(catalog, busPathIds, property)
{
    if (!(catalog instanceof Map)) return false;

    for (const rawBusId of busPathIds ?? [])
    {
        for (const group of catalog.get(String(rawBusId)) ?? [])
        {
            for (const state of group.states.values())
            {
                if (Number.isFinite(Number(state[property]))) return true;
            }
        }
    }
    return false;
}

/**
 * Evaluates additive Immediate Bus State properties across a dry ancestry.
 *
 * Every Bus and group adds its weighted state values; a current state with no
 * authored case adds nothing. LPF/HPF sums stay signed and unclamped, so a
 * negative value offsets another Bus before the caller's single clamp.
 *
 * @param {Map<string, Array<object>>|*} catalog Indexed bus State catalog; anything that is not a Map gives zeros.
 * @param {Iterable<string|number>|null|undefined} busPathIds Bus ids of the ancestry; each counts once.
 * @param {function(string, number=): Array<{state: *, weight: number}>} readGlobalStateWeights Reads a State group's weights at a time; a falsy reader gives zeros.
 * @param {number} [at=undefined] Context time to evaluate at.
 * @returns {{gainDb: number, pitchCents: number, lowPass: number, highPass: number}} Weighted sums of the Immediate groups' State values.
 */
export function evaluateBusStateProperties(
    catalog,
    busPathIds,
    readGlobalStateWeights,
    at = undefined,
)
{
    const result = {
        gainDb: 0,
        pitchCents: 0,
        lowPass: 0,
        highPass: 0,
    };

    if (!(catalog instanceof Map)
        || !readGlobalStateWeights)
    {
        return result;
    }

    const seen = new Set();

    for (const rawBusId of busPathIds ?? [])
    {
        const busId = String(rawBusId);

        if (seen.has(busId)) continue;
        seen.add(busId);

        for (const group of catalog.get(busId) ?? [])
        {
            if (group.effectiveSyncType !== 0) continue;

            const weights = readGlobalStateWeights(group.group, at);

            for (const entry of Array.isArray(weights) ? weights : [])
            {
                const weight = Number(entry.weight);
                const state = group.states.get(NormalizeIdentity(entry.state));

                if (!state || !Number.isFinite(weight) || weight <= 0)
                {
                    continue;
                }
                for (const property of Object.keys(result))
                {
                    result[property] += (Number(state[property]) || 0) * weight;
                }
            }
        }
    }
    return result;
}

/**
 * Evaluates additive Immediate Bus Volume state across one dry bus ancestry.
 *
 * @param {Map<string, Array<object>>|*} catalog Indexed bus State catalog.
 * @param {Iterable<string|number>|null|undefined} busPathIds Bus ids of the ancestry.
 * @param {function(string, number=): Array<{state: *, weight: number}>} readGlobalStateWeights Reads a State group's weights at a time.
 * @param {number} [at=undefined] Context time to evaluate at.
 * @returns {number} The `gainDb` sum from evaluateBusStateProperties.
 */
export function evaluateBusStateGainDb(
    catalog,
    busPathIds,
    readGlobalStateWeights,
    at = undefined,
)
{
    return evaluateBusStateProperties(
        catalog,
        busPathIds,
        readGlobalStateWeights,
        at,
    ).gainDb;
}
