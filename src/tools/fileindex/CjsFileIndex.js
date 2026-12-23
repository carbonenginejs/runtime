import { decodeUtf8 } from "#utils/text";
import { CjsFileIndexSource } from "./CjsFileIndexSource.js";
import { CjsFileIndexEntry } from "./CjsFileIndexEntry.js";
import { meta } from "#schema";

/** An immutable file index with deterministic declaration-order lookup. */
export class CjsFileIndex
{

    /** The index root, "res" or "app"; set by the constructor. */
    root = "";

    /** The index kind, such as "resfileindex"; set by the constructor. */
    kind = "";

    /** The index name; set by the constructor. */
    name = "";

    /** Where the index was loaded from, or null; set by the constructor. */
    sourceURL = null;

    /** The entries in declaration order; set by the constructor. @type {CjsFileIndexEntry[]} */
    entries = [];

    /** The number of entries; set by the constructor. */
    count = 0;

    _entriesByPath = null;

    /**
     * Normalizes the entries and indexes them by logical path, rejecting a duplicate
     * logical path or an entry whose root disagrees with the index root; entries
     * keep their declaration order and plain objects are upgraded to entries.
     * @param {Iterable} entries CjsFileIndexEntry instances or entry option objects.
     * @param {object} options root (default "res"), kind, name and sourceURL; name
     * defaults to "app" for an app root and "main" otherwise.
     */
    constructor(entries, options = {})
    {
        this.root = CjsFileIndexEntry.normalizeRoot(options.root ?? "res");
        this.kind = options.kind ?? `${this.root}fileindex`;
        this.name = normalizeName(options.name ?? (this.root === "app" ? "app" : "main"));
        this.sourceURL = normalizeSourceURL(options.sourceURL);
        this.entries = Array.from(entries, entry =>
            entry instanceof CjsFileIndexEntry
                ? entry
                : new CjsFileIndexEntry({ ...entry, root: this.root })
        );
        this.count = this.entries.length;
        this._entriesByPath = new Map();

        for (const entry of this.entries)
        {
            if (entry.root !== this.root)
            {
                throw new Error(`Invalid ${this.kind} entry root: ${entry.logicalPath}`);
            }

            if (this._entriesByPath.has(entry.logicalPath))
            {
                throw new Error(`Duplicate ${this.kind} resource: ${entry.logicalPath}`);
            }

            this._entriesByPath.set(entry.logicalPath, entry);
        }
    }

    /**
     * Normalizes the path against this index root first, so a rootless,
     * backslashed or mixed-case path still matches; returns null when the index
     * does not declare it.
     *
     * @param {string} logicalPath The path to look up.
     * @returns {CjsFileIndexEntry|null} The entry, or null.
     */
    Find(logicalPath)
    {
        return this._entriesByPath.get(
            CjsFileIndexEntry.normalizeLogicalPath(logicalPath, this.root)
        ) ?? null;
    }

    /**
     * Reports whether this index alone declares the path, without consulting
     * overlays or any other index.
     *
     * @param {string} logicalPath The path to look up.
     * @returns {boolean} Whether Find returns an entry.
     */
    Has(logicalPath)
    {
        return this.Find(logicalPath) !== null;
    }

    /**
     * Iterates the entries in declaration order.
     *
     * @returns {Iterator<CjsFileIndexEntry>} An iterator over `entries`.
     */
    [Symbol.iterator]()
    {
        return this.entries[Symbol.iterator]();
    }

    /**
     * Parses file-index text as one entry per non-empty line, numbering lines
     * from 1 so a malformed row is reported against its source line.
     *
     * Throws TypeError when `text` is not a string.
     *
     * @param {string} text The index text.
     * @param {object} [options={}] Index options, passed to the constructor: root (default "res"), kind, name and
     *   sourceURL.
     * @returns {CjsFileIndex} The index.
     */
    static parse(text, options = {})
    {
        if (typeof text !== "string")
        {
            throw new TypeError("file-index text must be a string.");
        }

        const root = CjsFileIndexEntry.normalizeRoot(options.root ?? "res");
        const entries = [];
        const lines = text.split(/\r?\n/u);

        for (let index = 0; index < lines.length; index++)
        {
            const line = lines[index].trim();

            if (line) entries.push(CjsFileIndexEntry.parse(line, index + 1, root));
        }

        return new CjsFileIndex(entries, { ...options, root });
    }

    /**
     * Parses text as the app-rooted appfileindex, which is the only index that
     * declares which resfileindexes a build has.
     *
     * @param {string} text The index text.
     * @param {object} [options={}] Index options; root and kind are fixed, name defaults to "app".
     * @returns {CjsFileIndex} The appfileindex.
     */
    static parseAppFileIndex(text, options = {})
    {
        return CjsFileIndex.parse(text, {
            ...options,
            root: "app",
            kind: "appfileindex",
            name: options.name ?? "app"
        });
    }

    /**
     * Parses text as a res-rooted resfileindex; pass options.name to distinguish
     * it from the other resfileindexes of the same build.
     *
     * @param {string} text The index text.
     * @param {object} [options={}] Index options; root and kind are fixed.
     * @returns {CjsFileIndex} The resfileindex.
     */
    static parseResFileIndex(text, options = {})
    {
        return CjsFileIndex.parse(text, { ...options, root: "res", kind: "resfileindex" });
    }

    /**
     * Decodes caller-supplied UTF-8 bytes in fatal mode, so malformed input
     * fails instead of silently producing replacement characters, then parses
     * them.
     *
     * @param {Uint8Array|ArrayBuffer|ArrayBufferView} bytes The index's UTF-8 bytes.
     * @param {object} [options={}] Index options, passed to parse.
     * @returns {CjsFileIndex} The index.
     */
    static decode(bytes, options = {})
    {
        return CjsFileIndex.parse(decodeUtf8(bytes, { fatal: true }), options);
    }

    /**
     * Decodes UTF-8 bytes as the app-rooted appfileindex.
     *
     * @param {Uint8Array|ArrayBuffer|ArrayBufferView} bytes The index's UTF-8 bytes.
     * @param {object} [options={}] Index options; root and kind are fixed, name defaults to "app".
     * @returns {CjsFileIndex} The appfileindex.
     */
    static decodeAppFileIndex(bytes, options = {})
    {
        return CjsFileIndex.decode(bytes, {
            ...options,
            root: "app",
            kind: "appfileindex",
            name: options.name ?? "app"
        });
    }

    /**
     * Decodes UTF-8 bytes as a res-rooted resfileindex.
     *
     * @param {Uint8Array|ArrayBuffer|ArrayBufferView} bytes The index's UTF-8 bytes.
     * @param {object} [options={}] Index options; root and kind are fixed.
     * @returns {CjsFileIndex} The resfileindex.
     */
    static decodeResFileIndex(bytes, options = {})
    {
        return CjsFileIndex.decode(bytes, { ...options, root: "res", kind: "resfileindex" });
    }

    /**
     * Fetches and decodes one index from a caller-supplied URL; it discovers
     * nothing, and the fetch implementation itself may be injected for tests or
     * non-browser hosts. Failures carry a code: CJS_FILEINDEX_FETCH_UNSUPPORTED
     * when no fetch exists, CJS_FILEINDEX_HTTP_ERROR for a non-ok response.
     * @param {string|object} source Anything the injected fetch accepts.
     * @param {object} options fetch, requestInit, root, kind and name; the
     * resolved response URL becomes the index sourceURL.
     * @returns {Promise<CjsFileIndex>} The decoded index.
     */
    static async load(source, options = {})
    {
        const fetchFunction = options.fetch ?? globalThis.fetch;

        if (typeof fetchFunction !== "function")
        {
            const error = new Error("fetch is unavailable in this environment.");
            error.code = "CJS_FILEINDEX_FETCH_UNSUPPORTED";
            throw error;
        }

        const response = await fetchFunction(source, options.requestInit);

        if (!response || !response.arrayBuffer)
        {
            throw new TypeError("file-index fetch must return a Response-like value.");
        }

        const sourceURL = response.url || String(source);

        if (response.ok === false)
        {
            const error = new Error(`Unable to load file index ${sourceURL}: HTTP ${response.status ?? "error"}.`);
            error.code = "CJS_FILEINDEX_HTTP_ERROR";
            error.status = response.status ?? null;
            error.sourceURL = sourceURL;
            throw error;
        }

        return CjsFileIndex.decode(await response.arrayBuffer(), {
            root: options.root,
            kind: options.kind,
            name: options.name,
            sourceURL
        });
    }

    /**
     * Fetches one URL and decodes it as the app-rooted appfileindex.
     *
     * @param {string|object} source Anything the injected fetch accepts.
     * @param {object} [options={}] Load options; root and kind are fixed, name defaults to "app".
     * @returns {Promise<CjsFileIndex>} The appfileindex.
     */
    static loadAppFileIndex(source, options = {})
    {
        return CjsFileIndex.load(source, {
            ...options,
            root: "app",
            kind: "appfileindex",
            name: options.name ?? "app"
        });
    }

    /**
     * Fetches one URL and decodes it as a res-rooted resfileindex.
     *
     * @param {string|object} source Anything the injected fetch accepts.
     * @param {object} [options={}] Load options; root and kind are fixed.
     * @returns {Promise<CjsFileIndex>} The resfileindex.
     */
    static loadResFileIndex(source, options = {})
    {
        return CjsFileIndex.load(source, { ...options, root: "res", kind: "resfileindex" });
    }

    /**
     * Reads the app:/resfileindex[_<name>].txt rows already present in an
     * appfileindex, naming the unsuffixed one "main"; this reads declarations
     * rather than probing any host, and rejects a duplicate or malformed name.
     *
     * Throws TypeError when `appFileIndex` is not an app-rooted CjsFileIndex.
     *
     * @param {CjsFileIndex} appFileIndex The appfileindex.
     * @returns {Array<{name: string, entry: CjsFileIndexEntry}>} One declaration per resfileindex row, in declaration
     *   order.
     */
    static discoverResFileIndexes(appFileIndex)
    {
        if (!(appFileIndex instanceof CjsFileIndex) || appFileIndex.root !== "app")
        {
            throw new TypeError("discoverResFileIndexes requires an appfileindex.");
        }

        const declarations = [];
        const names = new Set();

        for (const entry of appFileIndex.entries)
        {
            const match = entry.logicalPath.match(/^app:\/resfileindex(?:_([^/]+))?\.txt$/u);

            if (!match) continue;

            const name = match[1] ?? "main";

            if (!/^[a-z0-9][a-z0-9._-]*$/u.test(name) || names.has(name))
            {
                throw new Error(`Invalid or duplicate resfileindex declaration: ${name}`);
            }

            names.add(name);
            declarations.push({ name, entry });
        }

        return declarations;
    }

    /**
     * Loads every resfileindex an appfileindex declares, in parallel, and returns
     * { name, declaration, index } records. It never guesses where the
     * declared files are hosted, so one of baseURL or resolveURL is required.
     * Throws TypeError when neither is given.
     * @param {CjsFileIndex} appFileIndex The appfileindex whose declarations are loaded.
     * @param {object} options baseURL or resolveURL(entry, name), plus the fetch
     * and requestInit forwarded to each load.
     * @returns {Promise<Array<{name: string, declaration: CjsFileIndexEntry, index: CjsFileIndex}>>} One record per
     *   declaration, in declaration order.
     */
    static async loadDeclaredResFileIndexes(appFileIndex, options = {})
    {
        const declarations = CjsFileIndex.discoverResFileIndexes(appFileIndex);

        if (!options.resolveURL && options.baseURL === undefined)
        {
            throw new TypeError("loadDeclaredResFileIndexes requires baseURL or resolveURL.");
        }

        const loaded = await Promise.all(declarations.map(async declaration =>
        {
            const sourceURL = options.resolveURL
                ? options.resolveURL(declaration.entry, declaration.name)
                : CjsFileIndex.resolveLocationURL(options.baseURL, declaration.entry.location);
            const index = await CjsFileIndex.loadResFileIndex(sourceURL, {
                name: declaration.name,
                fetch: options.fetch,
                requestInit: options.requestInit
            });

            return { name: declaration.name, declaration: declaration.entry, index };
        }));

        return loaded;
    }

    /**
     * Joins one entry storage location onto a base URL through a throwaway
     * source, so the containment check that stops a location escaping its base
     * still applies.
     *
     * @param {string} baseURL The plain HTTP(S) base URL.
     * @param {string} location The entry's storage location.
     * @returns {string} The absolute URL.
     */
    static resolveLocationURL(baseURL, location)
    {
        return new CjsFileIndexSource({
            id: "default",
            baseURL
        }).Resolve(location);
    }

}

function normalizeName(value)
{
    if (typeof value !== "string" || value.trim() === "")
    {
        throw new TypeError("file-index name must be a non-empty string.");
    }

    return value.trim();
}

function normalizeSourceURL(value)
{
    if (value === undefined || value === null) return null;

    if (typeof value !== "string" || value.trim() === "")
    {
        throw new TypeError("file-index sourceURL must be a non-empty string or null.");
    }

    return value.trim();
}

meta.define("CjsFileIndex")(CjsFileIndex);
