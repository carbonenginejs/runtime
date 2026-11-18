import { CjsGraph } from "../../../global/graph/CjsGraph.js";
import { blue } from "#blue";

import { TriTextureParameter } from "../../../trinity/shader/parameter/TriTextureParameter.js";

/**
 * Prepares a hair style's material layers and draws them into stable hair and scalp targets sized by library data.
 * The caller schedules preparation and owns the supplied compositor; effects stay with that compositor and
 * loaded textures stay with resMan. Target wrappers are retained here, but their lifetime remains with the compositor.
 * Selection preparation is cached here; explicit retries retain resMan ownership and compositor-owned effects.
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

    /** Configured component and its selection records. */
    _component = null;
    _options = new Map();
    _paletteLabel = record => record.name;

    /**
     * Lists hair options without acquiring their material maps.
     * @param {object} component The hair component to configure.
     * @param {{paletteLabel?: function(object): string}} options Host palette labels.
     * @returns {Promise<void>}
     * @adapted Application selection ownership; labels remain the caller's presentation policy.
     */
    async Configure(component, { paletteLabel = record => record.name } = {})
    {
        const options = await this._build.Ready(blue.characterLibrary.FetchOptions(this._build.content.sex, "hair"));
        this._component = component;
        this._paletteLabel = paletteLabel;
        this._options = new Map(options.map(entry => [ entry.id, {
            id: entry.id, type: entry.typePath, entry, path: entry.path, resolved: false,
            maps: null, failures: new Set(), preparationError: null
        } ]));
        component.Configure([ ...this._options.values() ].map(style => ({ id: style.id, path: style.path, palettes: [] })),
            { option: "", resolve: id => this._Resolve(this._options.get(id)) });
        component.enabled = false;
    }

    /**
     * @param {object} style The listed selection record.
     * @returns {Promise<object>} Resolved component fields.
     * @adapted Resolves library facts atomically before exposing a selection.
     */
    async _Resolve(style)
    {
        const library = blue.characterLibrary, build = this._build;
        try
        {
            const facts = await build.Ready(library.FetchOptionPart(style.entry));
            const [ metadata, maps, records, areas, colors, modelAreas ] = await Promise.all([
                library.FetchPartMetadata(facts.folders), library.FetchOptionMaps(style.entry), library.FetchPalettes(style.entry),
                library.FetchColorAreas(style.entry), library.ResolveColors(style.entry), library.FetchOptionAreas(style.entry)
            ].map(promise => build.Ready(promise)));
            if (this._options.get(style.id) !== style) throw new Error("Hair resolution was superseded");
            const listed = record => ({ path: record.path, label: this._paletteLabel(record) });
            const primary = records.filter(record => record.areas.includes(1)).map(listed);
            const secondary = records.filter(record => !record.areas.includes(1)).map(listed);
            Object.assign(style, { folders: facts.folders, path: facts.part, roles: maps.roles,
                occludes: metadata ? metadata.occludes : [], utility: metadata ? metadata.shapes : { requests: [], occlusions: [] },
                colorAreas: areas, defaultPalette: colors.palette, model: modelAreas?.model ?? null, resolved: true });
            return { path: style.path, occludes: style.occludes, colorAreas: areas,
                defaultPalette: areas.length && style.defaultPalette ? style.defaultPalette : undefined,
                palettes: areas.length ? primary : [], secondaryPalettes: areas.length > 1 ? secondary : [],
                ...(areas.length > 1 && secondary.length ? { defaultSecondaryPalette: secondary[0].path } : {}) };
        }
        catch (error) { if (error.resource) style.failures.add(error.resource); throw error; }
    }

    /**
     * @param {object} style The selection being retried.
     * @returns {void}
     * @adapted Renews only failed shared handles on an explicit application retry.
     */
    _Retry(style)
    {
        style.preparationError = null;
        const resources = new Set([ ...style.failures, ...(style.maps ? this._Dependencies(style.maps) : []) ]);
        for (const [ path, resource ] of style.maps?.resources ?? []) if (!resource) resources.add(blue.resMan.GetResource(path));
        let renewed = false;
        for (const resource of resources)
            if (resource && blue.resMan.GetResourceStatus(resource).phase === "failed") { resource.Reload(); renewed = true; }
        if (renewed || style.maps?.state === "failed") style.maps = null;
    }

    /**
     * @param {string} id The selection id.
     * @param {object} provided Library construction overrides, including skeleton.
     * @param {boolean} [retry=false] Renew failed prerequisites explicitly.
     * @returns {Promise<object>} Library part construction input.
     * @adapted Supplies genuine library construction input to the native part owner.
     */
    async FetchPartBuildInput(id, provided, retry = false)
    {
        const style = this._options.get(id);
        if (!style) throw new Error("No hair option " + id);
        if (retry) this._Retry(style);
        try
        {
            await this._build.Ready(this._component.ResolveOption(id));
            return await this._build.Ready(blue.characterLibrary.FetchPartBuildInput(style.entry, provided));
        }
        catch (error) { if (error.resource) style.failures.add(error.resource); throw error; }
    }

    /**
     * @param {string} id The selection id.
     * @param {boolean} [retry=false] Renew failed prerequisites explicitly.
     * @returns {Promise<{hair: ?object, head: ?object}>} Prepared, renewed material layers.
     * @adapted Acquires cached selection layers, sharing preparation and retaining partial effects for teardown.
     */
    async PrepareSelection(id, retry = false)
    {
        const style = this._options.get(id);
        if (!style) throw new Error("No hair option " + id);
        if (retry) this._Retry(style);
        try { await this._build.Ready(this._component.ResolveOption(id)); }
        catch (error) { if (!this._build.closed) style.preparationError = error; throw error; }
        style.preparationError = null;
        if (style.maps?.state === "ready" && [ ...this._Dependencies(style.maps) ].some(resource =>
            resource && blue.resMan.GetResourceStatus(resource).phase === "purged")) style.maps = null;
        if (!style.maps)
        {
            const maps = { state: "pending", value: null, error: null, resources: new Map(), dependencies: new Set(), promise: null };
            style.maps = maps;
            maps.promise = this.PrepareMaps(style, maps).then(value =>
            {
                this._build.CheckActive();
                if (this._options.get(id) !== style || style.maps !== maps) throw new Error("Hair preparation was superseded");
                maps.value = value;
                maps.state = "ready";
                this._component.Rebuild();
                return value;
            }).catch(error =>
            {
                maps.error = error;
                maps.state = "failed";
                if (error.resource) style.failures.add(error.resource);
                if (this._build.closed && style.maps === maps) style.maps = null;
                throw error;
            });
            maps.promise.catch(() => {});
        }
        const maps = style.maps;
        try
        {
            const value = await this._build.Ready(maps.promise);
            if (maps.state === "failed") throw maps.error;
            for (const resource of this._Dependencies(maps))
                if (resource) await this._build.Ready(blue.resMan.Ready(resource));
            if (style.maps !== maps || this._options.get(id) !== style) throw new Error("Hair preparation was superseded");
            return value;
        }
        catch (error)
        {
            maps.error = error;
            maps.state = "failed";
            if (error.resource) style.failures.add(error.resource);
            if (this._build.closed && style.maps === maps) style.maps = null;
            throw error;
        }
    }

    /**
     * @param {string} id The selection id.
     * @returns {boolean} Whether preparation or dependency renewal is pending.
     * @adapted Required readiness propagates failure and reacquires purged shared handles.
     */
    SelectionWaiting(id)
    {
        const style = this._options.get(id);
        if (!style) throw new Error("No hair option " + id);
        if (style.preparationError) throw style.preparationError;
        const maps = style.maps;
        if (!maps) { this.PrepareSelection(id).catch(() => {}); return true; }
        if (maps.state === "failed") throw maps.error;
        if (maps.state !== "ready") return true;
        let waiting = false;
        for (const resource of this._Dependencies(maps))
        {
            if (!resource) { waiting = true; continue; }
            const status = blue.resMan.GetResourceStatus(resource);
            if (status.phase === "purged") { style.maps = null; this.PrepareSelection(id).catch(() => {}); return true; }
            if (status.phase === "failed")
            {
                maps.error = status.error || new Error("Hair map failed");
                maps.state = "failed";
                style.failures.add(resource);
                throw maps.error;
            }
            if (!resource.IsGood()) waiting = true;
        }
        return waiting;
    }

    /**
     * @param {object} maps The selection preparation record.
     * @returns {Set<object>} Input handles and current effect prerequisites, including neutral fills.
     * @adapted Native effect parameters retain shared texture ownership while selection readiness renews them.
     */
    _Dependencies(maps)
    {
        const resources = new Set([ ...maps.resources.values(), ...(maps.value ? [] : maps.dependencies) ]);
        for (const layer of [ maps.value?.hair, maps.value?.head, this._neutral ])
            for (const channel of [ "DiffuseMap", "NormalMap", "SpecularMap" ])
            {
                const effect = layer?.[channel]?.effect;
                if (!effect) continue;
                if (effect.effectResource) resources.add(effect.effectResource);
                for (const parameter of effect.resources ?? [])
                {
                    const texture = CjsGraph.cast(parameter, TriTextureParameter);
                    if (texture)
                    {
                        const resource = texture.GetResource();
                        if (resource) resources.add(resource);
                    }
                }
            }
        return resources;
    }

    /**
     * Returns resolved facts without starting work.
     * @param {string} id The selection id.
     * @returns {?object} The resolved selection and its preparation record.
     * @adapted Exposes application selection state without acquiring resources.
     */
    GetSelection(id) { const style = this._options.get(id); return style?.resolved ? style : null; }

    /**
     * Plans borrowed bindings without changing shared consumer lists; the part owner commits them.
     * @param {object} effect The native area's effect, with sampled parameters created by its owner.
     * @param {Set<string>} names Reflected sampled resource names.
     * @param {?string} region Authored atlas region.
     * @param {boolean} opaque Whether the area belongs to the opaque batch.
     * @param {{headSurface: object[], headComposed: object[]}} consumers Host consumer destinations.
     * @returns {?{region: string, resources: object[][], consumers: object[][]}} An uncommitted binding plan.
     * @adapted Application binding policy preserves the existing hair and scalp consumers.
     */
    GetAreaBindings(effect, names, region, opaque, { headSurface, headComposed })
    {
        if (![ "hair", "body", "acc", "head" ].includes(region)) return null;
        const resources = [], consumers = [];
        if (region !== "head")
        {
            for (const [ key, map ] of Object.entries(this._hairMaps))
                if (names.has(key)) resources.push([ effect.GetResourceByName(key), map.resource ]);
        }
        else
        {
            if (names.has("DiffuseMap"))
            {
                const parameter = effect.GetResourceByName("DiffuseMap");
                if (opaque) consumers.push([ headComposed, parameter ]);
                else resources.push([ parameter, this._scalp.resource ]);
            }
            if (names.has("NormalMap") && names.has("SpecularMap")) consumers.push([ headSurface, effect ]);
        }
        return { region, resources, consumers };
    }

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
     * @param {?object} [tracking=null] Internal selection dependency tracker.
     * @returns {Promise<{hair: ?object, head: ?object}>} The material layers; null where a region has no diffuse source.
     * @adapted Preserves the application's hair preparation sequence; Carbon has no native paper-doll source.
     */
    async PrepareMaps(style, tracking = null)
    {
        return { hair: await this._PrepareRegion(style, "hair", tracking), head: await this._PrepareRegion(style, "head", tracking) };
    }

    /**
     * Loads one region's optional maps and palette together, then creates its coverage-masked material layer.
     * @param {{ roles: object[], defaultPalette: ?string }} style The resolved style.
     * @param {string} region The region to prepare.
     * @param {?object} [tracking=null] Internal selection dependency tracker.
     * @returns {Promise<?object>} The material layer, or null after the reads when no diffuse source exists.
     * @adapted Uses existing library and compositor operations without adding resource or failure ownership.
     */
    async _PrepareRegion(style, region, tracking = null)
    {
        const c = this._compositor;
        const texture = async path =>
        {
            tracking?.resources.set(path, null);
            const resource = await c.Texture(path);
            tracking?.resources.set(path, resource);
            return resource;
        };
        const find = (family, suffix) => style.roles.find(role => role.family === family && role.region === region && role.suffix === suffix)?.path ?? null;
        const [ detail, zones, baked, normal, specular, palette ] = await Promise.all([
            ...[ find("colorize", "l"), find("colorize", "z"), find("comp", "d"), find("comp", "n"), find("comp", "s") ]
                .map(path => path ? texture(path) : null),
            style.defaultPalette ? this._build.Ready(blue.characterLibrary.FetchPalette(style.defaultPalette, {})) : null
        ]);
        const source = detail ?? baked;
        if (!source) return null;
        // A baked diffuse keeps its authored colour; only a colourise detail takes the zones.
        const layer = await c.CreateMaterialLayer({ detail: source, zones: detail ? zones : null, normal, specular },
            palette ? palette.colors : null, { coverage: true });
        if (tracking)
            for (const channel of [ "DiffuseMap", "NormalMap", "SpecularMap" ])
            {
                const effect = layer[channel]?.effect;
                if (!effect) continue;
                if (effect.effectResource) tracking.dependencies.add(effect.effectResource);
                for (const parameter of effect.resources ?? [])
                {
                    const texture = CjsGraph.cast(parameter, TriTextureParameter);
                    if (texture)
                    {
                        const resource = texture.GetResource();
                        if (resource) tracking.dependencies.add(resource);
                    }
                }
            }
        return layer;
    }

}
