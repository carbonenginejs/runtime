import { blue } from "#blue";
import { CjsPaperDollCompositor } from "../compositor/CjsPaperDollCompositor.js";

/**
 * Prepares one beard style's base material layer and draws its stable fur length target using the
 * caller's compositor and build waits. The compositor retains target and effects, resMan owns
 * loaded textures, and the caller owns selection, caching, dependencies and the fur effect.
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

    /** The stable fur length target; its lifetime remains with the supplied compositor. @type {?object} */
    _length = null;

    /** The neutral clear layer prepared for that target. @type {?object} */
    _neutral = null;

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
     * Allocates the one stable mipped fur length target before the authored effect binds its resource.
     * A second call cannot replace a resource already bound by the caller. Partial allocation remains
     * with the supplied compositor if neutral preparation fails.
     * @param {number[]} size Validated [width, height] from the character library.
     * @returns {Promise<object>} The stable texture resource to bind as the fur effect's length input.
     * @adapted Moves the application's beard target allocation without adding disposal or publication policy.
     */
    async PrepareTarget(size)
    {
        if (this._length) throw new Error("Beard length target is already prepared");
        this._length = this._compositor.TargetTexture(size[0], size[1], true);
        this._neutral = await this._compositor.NeutralLayers();
        return this._length.resource;
    }

    /**
     * Repaints the stable length target from the selected beard's own diffuse, excluding baked dependencies.
     * The caller skips this method when the beard is absent, unready or suppressed.
     * @param {object} layer The selected style's prepared material layer.
     * @param {ArrayLike<number>[]} colors The captured diffuse colours.
     * @returns {void}
     * @adapted Preserves the neutral clear, own-layer RGBA write and mip finish in that order.
     */
    DrawLength(layer, colors)
    {
        if (!this._length || !this._neutral) throw new Error("Beard length target is not prepared");
        layer.SetColors(colors);
        const c = this._compositor, target = this._length;
        c.Draw(target.target, target.width, target.height, this._neutral.DiffuseMap.effect,
            CjsPaperDollCompositor.full, true, true);
        const own = layer.DiffuseMap;
        c.Draw(target.target, target.width, target.height, own.effect, own.region, false, true);
        c.Finish(target.target);
    }

    /**
     * Prepares baked head diffuse dependencies in authored order, leaving their layers with the supplied compositor.
     * @param {string[]} paths Qualified diffuse paths from the character library.
     * @returns {Promise<object[]>} The dependency diffuse layers in the same order.
     * @adapted Moves the application's beard dependency layers from Graphene without changing selection.
     */
    async PrepareDependencies(paths)
    {
        const layers = [];
        for (const path of paths)
        {
            const detail = await this._compositor.Texture(path);
            layers.push((await this._compositor.CreateMaterialLayer({ detail }, null)).DiffuseMap);
        }
        return layers;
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
