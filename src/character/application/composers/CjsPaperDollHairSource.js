import { blue } from "#blue";

/**
 * Prepares a hair style's hair and scalp material layers from resolved library roles and its default palette.
 * The caller schedules preparation and owns the supplied compositor; effects stay with that compositor and
 * loaded textures stay with resMan. This source owns no targets, cache, retries or disposal policy.
 *
 * Ours (no Carbon counterpart): the client's paper doll is Python. Moved from Graphene's hair preparation.
 */
export class CjsPaperDollHairSource
{

    static className = "CjsPaperDollHairSource";

    /** The caller's compositor, which retains the prepared effects. @type {object} */
    _compositor = null;

    /** The build's cancellation-aware waits. @type {object} */
    _build = null;

    /**
     * @param {import("../compositor/CjsPaperDollCompositor.js").CjsPaperDollCompositor} compositor The existing compositor.
     * @param {{ Ready: function(Promise<*>): Promise<*> }} build The build served.
     * @adapted Application-owned hair preparation borrows its caller's compositor and cancellation boundary.
     */
    constructor(compositor, build)
    {
        this._compositor = compositor;
        this._build = build;
    }

    /**
     * Prepares the hair region before the scalp region, retaining each material layer's independent cutouts.
     * @param {{ roles: object[], defaultPalette: ?string }} style The resolved library roles and palette path.
     * @returns {Promise<{hair: ?object, head: ?object}>} The material layers; null where a region has no diffuse source.
     * @adapted Preserves the application's hair preparation sequence; Carbon has no native paper-doll source.
     */
    async PrepareMaps(style)
    {
        return { hair: await this._PrepareRegion(style, "hair"), head: await this._PrepareRegion(style, "head") };
    }

    /**
     * Loads one region's optional maps and palette together, then creates its coverage-masked material layer.
     * @param {{ roles: object[], defaultPalette: ?string }} style The resolved style.
     * @param {string} region The region to prepare.
     * @returns {Promise<?object>} The material layer, or null after the reads when no diffuse source exists.
     * @adapted Uses existing library and compositor operations without adding resource or failure ownership.
     */
    async _PrepareRegion(style, region)
    {
        const c = this._compositor;
        const find = (family, suffix) => style.roles.find(role => role.family === family && role.region === region && role.suffix === suffix)?.path ?? null;
        const [ detail, zones, baked, normal, specular, palette ] = await Promise.all([
            ...[ find("colorize", "l"), find("colorize", "z"), find("comp", "d"), find("comp", "n"), find("comp", "s") ]
                .map(path => path ? c.Texture(path) : null),
            style.defaultPalette ? this._build.Ready(blue.characterLibrary.FetchPalette(style.defaultPalette, {})) : null
        ]);
        const source = detail ?? baked;
        if (!source) return null;
        // A baked diffuse keeps its authored colour; only a colourise detail takes the zones.
        return c.CreateMaterialLayer({ detail: source, zones: detail ? zones : null, normal, specular },
            palette ? palette.colors : null, { coverage: true });
    }

}
