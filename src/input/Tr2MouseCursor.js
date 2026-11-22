import { exposure as be } from "#be";
import { type, meta } from "#schema";
import { IRoot } from "../blue/exposure/IRoot.js";
// Source: trinity/trinity/UI/Tr2MouseCursor.h
// Source: trinity/trinity/UI/Tr2MouseCursor.cpp
// Source: trinity/trinity/UI/Tr2MouseCursor_Blue.cpp

const CSS_CURSOR_KEYWORDS = new Set([
    "auto", "default", "none", "context-menu", "help", "pointer", "progress", "wait",
    "cell", "crosshair", "text", "vertical-text", "alias", "copy", "move", "no-drop",
    "not-allowed", "grab", "grabbing", "all-scroll", "col-resize", "row-resize",
    "n-resize", "e-resize", "s-resize", "w-resize", "ne-resize", "nw-resize",
    "se-resize", "sw-resize", "ew-resize", "ns-resize", "nesw-resize", "nwse-resize",
    "zoom-in", "zoom-out"
]);

/**
 * Browser adaptation of CarbonEngine's mouse cursor using CSS cursor values.
 */
export class Tr2MouseCursor
{
    /**
     * The browser CSS cursor value, or null when no representation resolved.
     * Stands in for Carbon's platform m_cursor handle (Tr2MouseCursor.h:31).
     * @type {string|null}
     */
    cssCursor = null;

    /**
     * Hotspot x offset in pixels of the selected representation.
     * @type {number}
     */
    hotspotX = 0;

    /**
     * Hotspot y offset in pixels of the selected representation.
     * @type {number}
     */
    hotspotY = 0;

    /**
     * Width in pixels of the selected representation, or 0 when unknown.
     * @type {number}
     */
    width = 0;

    /**
     * Height in pixels of the selected representation, or 0 when unknown.
     * @type {number}
     */
    height = 0;

    /**
     * Object URL this cursor created and must revoke, or null.
     * @type {string|null}
     */
    _objectUrl = null;

    /** Creates an optional browser CSS cursor from one or more representations. */
    constructor(bitmap = null, hotspotX = 0, hotspotY = 0, representations = [])
    {
        if (bitmap !== null) this.Create(bitmap, hotspotX, hotspotY, representations);
    }

    /**
     * Initializes this cursor using Carbon's constructor-style method name.
     *
     * @adapted
     * @renamed py__init__
     * @carbon
     */
    __init__(bitmap, hotspotX = 0, hotspotY = 0, representations = [])
    {
        this.Create(bitmap, hotspotX, hotspotY, representations);
    }

    /**
     * Selects a usable representation and creates its CSS cursor value.
     *
     * The bitmap, then each alternate representation, is tried in order: a CSS
     * keyword, a URL or `url(...)` string, a canvas-like object
     * (`toDataURL`), an object with `url`, `src` or `dataURL`, or a
     * blob-like source turned into an object URL that the next Create or
     * Destruct() revokes. Returns false when none resolves.
     *
     * The previous cursor is released first, inline, as Carbon's Create
     * releases m_cursor before building the new one (Tr2MouseCursor.cpp:274-279).
     *
     * @adapted
     */
    Create(bitmap, hotspotX = 0, hotspotY = 0, representations = [])
    {
        if (this._objectUrl && typeof globalThis.URL?.revokeObjectURL === "function")
        {
            globalThis.URL.revokeObjectURL(this._objectUrl);
        }
        this._objectUrl = null;
        this.cssCursor = null;

        const candidates = [ bitmap, ...(representations ?? []) ];
        let source = null;
        let selected = null;
        for (const candidate of candidates)
        {
            source = this._resolveSource(candidate);
            if (source)
            {
                selected = candidate;
                break;
            }
        }
        if (!source) return false;

        this.hotspotX = Math.max(0, Math.trunc(Number(hotspotX) || 0));
        this.hotspotY = Math.max(0, Math.trunc(Number(hotspotY) || 0));
        this.width = Number(selected?.width) || 0;
        this.height = Number(selected?.height) || 0;
        this.cssCursor = CSS_CURSOR_KEYWORDS.has(source)
            ? source
            : `url("${source.replace(/["\\\n\r]/gu, character => `\\${character}`)}") ${this.hotspotX} ${this.hotspotY}, auto`;
        return true;
    }

    /**
     * Reports whether this cursor has a usable CSS value.
     *
     * @adapted
     */
    IsValid()
    {
        return typeof this.cssCursor === "string" && this.cssCursor.length > 0;
    }

    /**
     * isValid (MAP_PROPERTY_READONLY): Carbon's property over IsValid, which the macro calls.
     * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/UI/Tr2MouseCursor_Blue.cpp:40).
     *
     * @adapted
     */
    get isValid()
    {
        return this.IsValid();
    }

    /**
     * Applies this cursor to a style-bearing browser target.
     *
     * @adapted
     * @carbon
     */
    Apply(target = globalThis.document?.documentElement)
    {
        if (!this.IsValid() || !target?.style) return false;
        target.style.cursor = this.cssCursor;
        return true;
    }

    /**
     * Releases any owned object URL and clears the cursor value.
     *
     * Carbon: ~Tr2MouseCursor (trinity/trinity/UI/Tr2MouseCursor.cpp:26-34).
     * @adapted Browser URL/CSS cleanup replaces native cursor deletion; graph dispatch retains the existing teardown.
     */
    _Destructor()
    {
        if (this._objectUrl && typeof globalThis.URL?.revokeObjectURL === "function")
        {
            globalThis.URL.revokeObjectURL(this._objectUrl);
        }
        this._objectUrl = null;
        this.cssCursor = null;
    }

    /** Resolves one cursor representation to a CSS-compatible source. */
    _resolveSource(bitmap)
    {
        if (typeof bitmap === "string")
        {
            const value = bitmap.trim();
            if (!value) return null;
            if (CSS_CURSOR_KEYWORDS.has(value)) return value;
            const match = /^url\(["']?(.*?)["']?\)(?:\s|,|$)/u.exec(value);
            return match ? match[1] : value;
        }
        if (!bitmap || typeof bitmap !== "object") return null;
        if (typeof bitmap.toDataURL === "function") return bitmap.toDataURL();
        for (const key of [ "url", "src", "dataURL" ])
        {
            if (typeof bitmap[key] === "string" && bitmap[key]) return bitmap[key];
        }
        if (typeof globalThis.URL?.createObjectURL === "function")
        {
            try
            {
                this._objectUrl = globalThis.URL.createObjectURL(bitmap.blob ?? bitmap);
                return this._objectUrl;
            }
            catch
            {
                return null;
            }
        }
        return null;
    }
}



meta.decorateField(Tr2MouseCursor, "isValid", type.boolean);
be.define({
    name: "Tr2MouseCursor",
    // Tr2MouseCursor.h:16: the C++ base list, in Carbon's order.
    inherit: [ IRoot ],
    members: [
        [ be.METHOD, "Create", be.WRAP_OPTIONAL_ARGS, 1 ],
        [ be.METHOD, "IsValid", be.WRAP ],
        [ be.PROP_RO, "isValid" ]
    ]
})(Tr2MouseCursor);
