import { blue } from "#blue";

/**
 * Prepares one beard style's base material layer using the caller's compositor and build waits.
 * The compositor retains generated effects, resMan owns loaded textures, and the caller owns
 * selection, caching, dependencies, the fur effect and target composition.
 *
 * Ours (no Carbon counterpart): the client's paper doll is Python. Moved from Graphene's beard preparation.
 */
export class CjsPaperDollBeardSource
{

    static className = "CjsPaperDollBeardSource";

    /** The caller's compositor. @type {object} */
    _compositor = null;

    /** The build's cancellation-aware waits. @type {object} */
    _build = null;

    /**
     * @param {import("../compositor/CjsPaperDollCompositor.js").CjsPaperDollCompositor} compositor The existing compositor.
     * @param {{ Ready: function(Promise<*>): Promise<*> }} build The build served.
     */
    constructor(compositor, build)
    {
        this._compositor = compositor;
        this._build = build;
    }

    /**
     * Loads the optional maps and default palette together, then prepares the coverage-masked beard layer.
     * A baked diffuse substitutes for missing colourise detail; the supplied zones remain unchanged.
     * @param {{detail: ?string, zones: ?string, diffuse: ?string, normal: ?string, specular: ?string, palette: ?string}} style
     *   Resolved library map and palette paths.
     * @returns {Promise<object>} The material layer, owned by the supplied compositor.
     * @adapted Preserves the existing beard material preparation without adding selection or resource ownership.
     */
    async PrepareMaps(style)
    {
        const c = this._compositor, texture = path => path ? c.Texture(path) : null;
        const [ detail, zones, diffuse, normal, specular, palette ] = await Promise.all([
            texture(style.detail), texture(style.zones), texture(style.diffuse), texture(style.normal),
            texture(style.specular), style.palette ? this._build.Ready(blue.characterLibrary.FetchPalette(style.palette, {})) : null
        ]);
        return c.CreateMaterialLayer({ detail: detail ?? diffuse, zones, normal, specular },
            palette?.colors ?? null, { coverage: true });
    }

}
