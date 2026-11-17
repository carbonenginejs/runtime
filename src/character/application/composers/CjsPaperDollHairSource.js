import { blue } from "#blue";

/**
 * Prepares a hair style's material layers and draws them into stable hair and scalp targets sized by library data.
 * The caller schedules preparation and owns the supplied compositor; effects stay with that compositor and
 * loaded textures stay with resMan. Target wrappers are retained here, but their lifetime remains with the compositor.
 * This source adds no cache, retries or disposal policy.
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

    /** The stable hair material targets, in diffuse/normal/specular order. @type {?object} */
    _hairMaps = null;

    /** The stable scalp-only diffuse target. @type {?object} */
    _scalp = null;

    /** The existing neutral layers used where a selected style supplies no channel. @type {?object} */
    _neutral = null;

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
     * Prepares this source's targets once, before mesh consumers bind their stable texture resources. Partial
     * initialization remains owned by the supplied compositor if allocation or neutral preparation fails.
     * @param {{hair: number[], scalp: number[]}} sizes Validated target dimensions from the character library.
     * @returns {Promise<{hair: Object<string, object>, scalp: object}>} The stable hair channels and scalp-only diffuse.
     * @adapted Application hair targets preserve the existing allocation order and mip chains with library-owned sizes.
     */
    async PrepareTargets({ hair, scalp })
    {
        const target = size => this._compositor.TargetTexture(size[0], size[1], true);
        this._hairMaps = { DiffuseMap: target(hair), NormalMap: target(hair), SpecularMap: target(hair) };
        this._scalp = target(scalp);
        this._neutral = await this._compositor.NeutralLayers();
        return { hair: Object.fromEntries(Object.entries(this._hairMaps).map(([ key, map ]) => [ key, map.resource ])),
            scalp: this._scalp.resource };
    }

    /**
     * Draws ready material layers into the existing targets, then finishes all four mip chains. Selection,
     * suppression and mesh visibility remain the caller's; failed draws keep their existing partial-write behavior.
     * @param {{hair: ?object, head: ?object}} maps The prepared hair and scalp layers.
     * @param {ArrayLike<number>[]} colors The captured diffuse colours.
     * @returns {void}
     * @adapted Moves the application's stable hair target pass without adding publication, rollback or lifetime policy.
     */
    DrawMaps({ hair, head }, colors)
    {
        hair?.SetColors(colors);
        head?.SetColors(colors);
        const c = this._compositor;
        for (const [ key, map ] of Object.entries(this._hairMaps))
        {
            const drawn = hair?.[key] || this._neutral[key];
            c.Draw(map.target, map.width, map.height, drawn.effect, drawn.region, true, true);
        }
        const scalp = head ? head.DiffuseMap : this._neutral.DiffuseMap;
        c.Draw(this._scalp.target, this._scalp.width, this._scalp.height, scalp.effect, scalp.region, true, true);
        for (const map of [ ...Object.values(this._hairMaps), this._scalp ]) c.Finish(map.target);
    }

    /**
     * The ready scalp layer's diffuse in the captured colours, retaining its effect and cutout identities.
     * @param {{head: ?object}} maps The selected style's prepared maps.
     * @param {ArrayLike<number>[]} colors The captured diffuse colours.
     * @returns {?{effect: object, region: Float32Array}} A fresh layer wrapper, or null without a scalp layer.
     * @adapted Application head-layer selection moves from the host without adding readiness or suppression policy.
     */
    GetHeadDiffuse(maps, colors)
    {
        if (!maps.head) return null;
        maps.head.SetColors(colors);
        const { effect, region } = maps.head.DiffuseMap;
        return { effect, region };
    }

    /**
     * The ready scalp layer for a requested channel, without changing its colours.
     * @param {{head: ?object}} maps The selected style's prepared maps.
     * @param {string} channel The channel requested by the composition.
     * @returns {object[]} A fresh array retaining the existing layer, or empty where absent.
     * @adapted Preserves the application's channel lookup; region gating and lazy selection remain with the caller.
     */
    GetHeadSurface(maps, channel)
    {
        const layer = maps.head && maps.head[channel];
        return layer ? [ layer ] : [];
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
