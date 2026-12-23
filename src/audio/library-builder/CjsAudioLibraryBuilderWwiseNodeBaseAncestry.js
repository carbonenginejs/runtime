import { meta } from "#schema";

// CarbonEngineJS original (no Carbon counterpart).


/** Traces and caches mechanical Wwise NodeBase parent ancestry. */
export class CjsAudioLibraryBuilderWwiseNodeBaseAncestry
{
    /** Each traced node's leaf-to-root trace, by id. */
    _cache = new Map();

    /** Looks up a parsed NodeBase by id, given at construction. */
    _getNodeBase = null;

    /**
     * Creates a tracer over one immutable parsed NodeBase catalog.
     *
     * @param {function(number): (object|null|undefined)} getNodeBase Returns the parsed NodeBase for an id, or a falsy value when it is unknown.
     */
    constructor(getNodeBase)
    {
        this._getNodeBase = getNodeBase;
    }

    /**
     * Returns one leaf-to-root trace with an explicit terminal condition.
     *
     * The walk follows each NodeBase's `directParentId` and stops at a zero
     * parent (`root`), an unknown id (`missing`) or a repeated id (`cycle`).
     * Each start id's result is cached and returned again on later calls.
     *
     * @param {number|string} rawID Start node id, read as an unsigned 32-bit integer.
     * @returns {{startId: number, entries: Array<{id: number, nodeBase: object, parentId: number}>, terminal: string, terminalId: number}} The trace; `terminalId` is the missing or repeated id, or 0 at the root.
     */
    Trace(rawID)
    {
        const startId = Number(rawID) >>> 0;
        const cached = this._cache.get(startId);

        if (cached)
        {
            return cached;
        }

        const entries = [];
        const visited = new Set();
        let current = startId;
        let terminal = "root";
        let terminalId = 0;

        while (current)
        {
            if (visited.has(current))
            {
                terminal = "cycle";
                terminalId = current;
                break;
            }
            visited.add(current);

            const nodeBase = this._getNodeBase(current);

            if (!nodeBase)
            {
                terminal = "missing";
                terminalId = current;
                break;
            }

            const parentId = Number(nodeBase.directParentId) >>> 0;

            entries.push({ id: current, nodeBase, parentId });
            current = parentId;
        }

        const result = { startId, entries, terminal, terminalId };

        this._cache.set(startId, result);
        return result;
    }
}

meta.define("CjsAudioLibraryBuilderWwiseNodeBaseAncestry")(CjsAudioLibraryBuilderWwiseNodeBaseAncestry);
