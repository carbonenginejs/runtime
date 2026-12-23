import { CjsFileIndex } from "./CjsFileIndex.js";
import { CjsFileIndexSource } from "./CjsFileIndexSource.js";
import { meta } from "#schema";

/** One caller-supplied manual replacement or fallback resfileindex layer. */
export class CjsFileIndexOverlay
{

    /** The layer name; set by the constructor. */
    name = "";

    /** "override" or "fallback"; set by the constructor. */
    mode = "fallback";

    /** The res-rooted index this layer wraps; set by the constructor. @type {CjsFileIndex|null} */
    index = null;

    /** The source for unprefixed locations, or null for the library default; set by the constructor. @type {string|null} */
    sourceID = null;

    /**
     * Wraps one caller-supplied resfileindex as a named layer; the
     * index must be res-rooted, and the mode fixes precedence for the layer's
     * whole lifetime.
     * @param {string} mode "override" wins over the official indexes, "fallback"
     * loses to them.
     * @param {string|null} sourceID Source used for entries whose location carries
     * no source prefix; null defers to the library's "default" source.
     */
    constructor({ name, mode = "fallback", index, sourceID = null })
    {
        this.name = CjsFileIndexOverlay.normalizeName(name);
        this.mode = CjsFileIndexOverlay.normalizeMode(mode);

        if (!(index instanceof CjsFileIndex) || index.root !== "res")
        {
            throw new TypeError("File-index overlays require a resfileindex.");
        }

        this.index = index;
        this.sourceID = sourceID === null
            ? null
            : CjsFileIndexSource.normalizeID(sourceID);
    }

    /**
     * Returns the entry this overlay declares for the path, or null; an overlay
     * never consults another layer, so precedence is the library's job.
     *
     * @param {string} logicalPath The path to look up.
     * @returns {CjsFileIndexEntry|null} The entry, or null.
     */
    Find(logicalPath)
    {
        return this.index.Find(logicalPath);
    }

    /**
     * Reports whether this overlay declares the path, which is what decides
     * whether its mode gets a chance to win.
     *
     * @param {string} logicalPath The path to look up.
     * @returns {boolean} Whether the wrapped index declares the path.
     */
    Has(logicalPath)
    {
        return this.index.Has(logicalPath);
    }

    /**
     * Parses resfileindex text straight into an overlay, applying the overlay
     * name to the wrapped index as well so both report the same layer name.
     *
     * @param {string} text The resfileindex text.
     * @param {object} [options={}] Overlay options.
     * @param {string} options.name The layer name.
     * @param {string} [options.mode="fallback"] `override` or `fallback`.
     * @param {string|null} [options.sourceID=null] Source for entries whose location carries no source prefix.
     * @param {string} [options.sourceURL] Where the text was loaded from.
     * @returns {CjsFileIndexOverlay} The overlay.
     */
    static parse(text, options = {})
    {
        return new CjsFileIndexOverlay({
            name: options.name,
            mode: options.mode,
            sourceID: options.sourceID,
            index: CjsFileIndex.parseResFileIndex(text, {
                name: options.name,
                sourceURL: options.sourceURL
            })
        });
    }

    /**
     * Lowercases and validates a layer name; the library applies this same rule
     * to loaded index names, so the two namespaces cannot collide.
     *
     * Throws TypeError for a name that does not start with a letter or digit and continue with letters, digits, `.`,
     * `_` or `-`.
     *
     * @param {*} value The name; converted to a string and trimmed.
     * @returns {string} The lowercased name.
     */
    static normalizeName(value)
    {
        const name = String(value ?? "").trim().toLowerCase();

        if (!/^[a-z0-9][a-z0-9._-]*$/u.test(name))
        {
            throw new TypeError(`Invalid file-index overlay name: ${value}`);
        }

        return name;
    }

    /**
     * Accepts only "override" or "fallback"; there is no default precedence for
     * an unrecognized mode.
     *
     * Throws TypeError for any other value.
     *
     * @param {*} value The mode; converted to a string, trimmed and lowercased.
     * @returns {string} `override` or `fallback`.
     */
    static normalizeMode(value)
    {
        const mode = String(value ?? "").trim().toLowerCase();

        if (mode !== "override" && mode !== "fallback")
        {
            throw new TypeError(`Invalid file-index overlay mode: ${value}`);
        }

        return mode;
    }

}

meta.define("CjsFileIndexOverlay")(CjsFileIndexOverlay);
