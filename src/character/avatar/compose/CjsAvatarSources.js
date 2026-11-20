import * as CcpLog from "../../../global/logging/ccpLog.js";
import { CjsAvatarDataOutput } from "../data/CjsAvatarDataOutput.js";
import { CjsAvatarDataPartType } from "../data/CjsAvatarDataPartType.js";
import { CjsCharacterDataTextureRole } from "../data/CjsCharacterDataTextureRole.js";

/**
 * @typedef {import("../CjsAvatarPart.js").CjsAvatarPart} CjsAvatarPart
 * @typedef {import("../data/CjsAvatarDataTarget.js").CjsAvatarDataTarget} CjsAvatarDataTarget
 * @typedef {import("../data/CjsAvatarDataMgr.js").CjsAvatarMapData} CjsAvatarMapData
 * @typedef {import("../data/CjsAvatarDataMgr.js").CjsAvatarMapRole} CjsAvatarMapRole
 * @typedef {import("../data/CjsAvatarDataMgr.js").CjsAvatarPaletteData} CjsAvatarPaletteData
 * @typedef {import("../data/CjsAvatarDataMgr.js").CjsAvatarPattern} CjsAvatarPattern
 * @typedef {import("../../model/catalog/CjsProjectedDecal.js").CjsProjectedDecal} CjsProjectedDecal
 */

/**
 * What the avatar factory hands the sources for one part: the catalogue's answers for its item (`maps`,
 * `CjsAvatarDataMgr.GetPartMapData`; `palettes`, `GetPartPaletteData`), the composed targets in binding order (the
 * generic's `targetOrder`), the textures a coverage clear draws (the generic's `coverageClears`), and the generic's
 * coverage and colourising rules (`coverageClearOperation`, `coverageChannel`, `colorizedOperation`,
 * `colorizedPlainOperation`, `patternOperation`). For the foundation (the archetype part type), `foundation` holds its
 * maps by region, then channel; it is null for any other part.
 * @typedef {{ maps: CjsAvatarMapData, palettes: CjsAvatarPaletteData, targets: CjsAvatarDataTarget[],
 *   coverageClears: Array<{ name: string, value: string }>, coverageClearOperation: string, coverageChannel: string,
 *   colorizedOperation: string, colorizedPlainOperation: string, patternOperation: string,
 *   foundation?: ?Object<string, Object<string, string>> }} CjsAvatarSourceData
 */

/**
 * What the tattoo bake draws for a projected layer: the bake effect's path, the bake target's size and clear colour,
 * and the effect's textures and parameters by name (a vector as four numbers, a float as a number).
 * @typedef {{ effect: string, size: number[], clearColor: number[], textures: Object<string, string>,
 *   parameters: Object<string, number|number[]> }} CjsAvatarBake
 */

/**
 * One bake layer, as data: the target it draws into, the region and channel of that target's output, the compositing
 * operation (a compositor operation name: `Simple`, `Colorized`, `Twist`, `MaskedNormal`, `Copy`, `ColorizedMasked`,
 * `BlitIntoAlphaWithZones`), the textures it reads by role (`texture`, the map drawn; `zone`, the zone map it is
 * colourised through; `coverage`, the diffuse whose alpha it draws through; `mask`, the detail a masked operation reads),
 * its colours for areas 1 to 3 (null for an area it does not set; none for a layer that takes no colours), and its
 * weight. A projected layer also carries its `bake`: its `texture` is the bake's output, which the compositor binds.
 * A patterned layer carries its `pattern` (its texture is also its `pattern` role). A base layer that copies another
 * output names it in `reads`: its `texture` is that output's composed texture, which the compositor binds. A layer
 * for one output of several with the same target, region and channel names it in `output` ("" for the first).
 * The cutout of each texture is read from the loaded texture, by the compositor.
 * @typedef {{ target: string, region: string, channel: string, operation: string, textures: Object<string, string>,
 *   colours: Array<?Float32Array>|null, weight: number, bake: ?CjsAvatarBake, pattern: ?CjsAvatarPattern,
 *   reads: string, output: string }} CjsAvatarLayer
 */


/**
 * Turns one part's settings and its item's catalogue answers into bake layers for the compositor, each holding its
 * resources by path. Holds no rule: the regions, the operations a channel takes, the clears, the targets, the colours
 * and the bake's values come from the part-type rules, the generic and the texture roles, all as data. It never calls
 * the catalogue and never resolves a path: the avatar factory hands it what the catalogue answered. Called by the
 * baked-layer build class (layer 8), which writes the layers' paths into the doll's slots.
 *
 * Ours (extensions register): Carbon ships no paper doll; the client's is Python. Today's layer sources moved here as
 * data in, data out: `CjsPaperDollMapDecalSource` (decals), `CjsPaperDollColorizedSource` and the skin and eyes
 * composers (colourised parts), `CjsPaperDollMaterialSource` (garments), the head halves of `CjsPaperDollHairSource`
 * and `CjsPaperDollBeardSource`, and `CjsPaperDollProjectionSource` with Graphene's `tattoos.js` parameter packing
 * (projected parts). Today's sources build effects; here the compositor builds them from the layers (layer 7).
 */
export class CjsAvatarSources
{

    /** The class's registered name; never `Function.name`. The sources are statics, not on the graph. */
    static className = "CjsAvatarSources";

    /**
     * The bake layers one part produces, in drawing order: for the foundation (the archetype part type), the base layer
     * of every output (`getBaseLayers`); for a projected part (`blend` `PROJECTION`), its projection's layer
     * (`getProjectedLayers`); for a part type that composes nothing (no blend), none; otherwise the layers of its maps
     * (`getMapLayers`): a meshed accessory (`MESH`) draws its maps into its own outputs, which its `regions` name.
     * @param {CjsAvatarPart} partData The part's settings: its colours, palette choice and weight.
     * @param {CjsAvatarDataPartType} partType The part type's rules.
     * @param {CjsAvatarSourceData} mapData What the catalogue answered for the part's item, and the generic's targets.
     * @returns {CjsAvatarLayer[]}
     */
    static getLayers(partData, partType, mapData)
    {
        if (partType.archetype) return CjsAvatarSources.getBaseLayers(mapData);

        switch (partType.blend)
        {
            case CjsAvatarDataPartType.Blend.PROJECTION:
                return CjsAvatarSources.getProjectedLayers(partData, partType, mapData);

            case CjsAvatarDataPartType.Blend.DECAL:
            case CjsAvatarDataPartType.Blend.COLORIZE:
            case CjsAvatarDataPartType.Blend.MATERIAL:
            case CjsAvatarDataPartType.Blend.MESH:
                return CjsAvatarSources.getMapLayers(partData, partType, mapData);

            default:
                return [];
        }
    }

    /**
     * The layers of a part's maps. For each of the part type's regions (or, with none, each region its maps carry), the
     * maps of that region are drawn in their role's order: those that replace, then those that add. Each map with an
     * operation is one layer per operation its channel takes (the part type's `channelOperations`, else its role's own)
     * into the part type's target with an output for the region and channel; a map with no such target is not drawn here
     * (an eyebrow's normal and specular dress its carrier mesh: the build class's). A colourised map (the generic's
     * `colorizedOperation`) is colourised through its region's zone map (the map whose role is its input) when it has
     * one and the part has colours, else drawn as it is (`colorizedPlainOperation`), as the role table says; with a
     * patterned palette it draws through the pattern instead (`patternOperation`). The region's coverage is its map in
     * the generic's `coverageChannel`, the colourised one first. A covered map drawn with its role's operation, unless the
     * part type draws its maps `uncovered`, and a coverage clear, draw through the coverage. A part type whose palettes
     * carry specular colours
     * (`paletteSpecular`) draws its listed operations through the zone map inside the coverage's alpha, in those
     * colours. A part type that clears under its coverage (`coverageClear`) first draws each of the generic's clears
     * into its channel (`coverageClearOperation`, whose region is the coverage's).
     *
     * Ours: today's `CjsPaperDollMapDecalSource.Prepare` (`:116-144`), `CjsPaperDollColorizedSource._Resolve` and
     * `GetLayers` (`:171-200, 281-304`), `CjsPaperDollMaterialSource.GetLayers` and `_LoadMaps` (`:325-382`), the eyes
     * composer (`:168-198`), the skin composer (`:84-121`), the hair source's `_PrepareRegion` (`:380-404`) and an
     * accessory's private material layers (`CjsPaperDollInstance.js:1848-1860`), read as data.
     * @param {CjsAvatarPart} partData The part's settings.
     * @param {CjsAvatarDataPartType} partType The part type's rules.
     * @param {CjsAvatarSourceData} mapData The catalogue's answers and the generic's targets.
     * @returns {CjsAvatarLayer[]}
     */
    static getMapLayers(partData, partType, mapData)
    {
        const roles = mapData.maps.roles, colours = CjsAvatarSources.getColours(partData, partType, mapData.palettes);
        const regions = partType.regions.length > 0
            ? partType.regions.map(entry => ({ output: entry.name, maps: entry.value }))
            : Array.from(new Set(roles.map(role => role.region)), region => ({ output: region, maps: region }));

        const layers = [];
        for (const { output, maps } of regions)
        {
            const inRegion = roles.filter(role => role.region === maps);
            const zone = CjsAvatarSources.one(inRegion, role => role.inputOf !== "");
            // The coverage: the colourised detail, else the coverage channel's map drawn as it is (the hair source's
            // `detail ?? baked`, `CjsPaperDollHairSource.js:396`).
            const diffuse = CjsAvatarSources.one(inRegion, role => role.property === mapData.coverageChannel && role.operation === mapData.colorizedOperation)
                ?? CjsAvatarSources.one(inRegion, role => role.property === mapData.coverageChannel && role.operation !== "");
            const coverage = diffuse === null ? "" : diffuse.path;

            if (partType.coverageClear && diffuse !== null)
            {
                for (const clear of mapData.coverageClears)
                {
                    const target = CjsAvatarSources.getTarget(partType, mapData.targets, output, clear.name);
                    if (target !== "") layers.push(CjsAvatarSources.layer(target, output, clear.name, mapData.coverageClearOperation, { texture: clear.value, coverage }, null, 1));
                }
            }

            // Replacements before additions (`CjsPaperDollMapDecalSource.js:127`); a stable sort keeps the roles' order.
            const add = CjsCharacterDataTextureRole.Plan.add;
            const ordered = inRegion.filter(role => role.operation !== "").sort((a, b) => (a.plan === add) - (b.plan === add));
            for (const role of ordered)
            {
                const target = CjsAvatarSources.getTarget(partType, mapData.targets, output, role.property);
                if (target === "") continue;

                const listed = partType.channelOperations.filter(entry => entry.name === role.property);
                const operations = listed.length > 0 ? listed.map(entry => entry.value) : [ role.operation ];
                for (const operation of operations)
                {
                    const textures = { texture: role.path };
                    let drawn = operation, layerColours = null, pattern = null;
                    if (operation === role.operation && role.operation === mapData.colorizedOperation)
                    {
                        if (zone !== null && colours !== null)
                        {
                            textures.zone = zone.path;
                            layerColours = colours.colors;
                            // A patterned palette draws through its pattern instead (`CjsPaperDollMaterialLayer.DiffuseFor`, :47-53).
                            pattern = mapData.palettes.pattern;
                            if (pattern !== null)
                            {
                                drawn = mapData.patternOperation;
                                textures.pattern = pattern.map;
                            }
                        }
                        else drawn = mapData.colorizedPlainOperation;
                    }
                    else if (listed.length > 0 && partType.paletteSpecular && zone !== null && diffuse !== null)
                    {
                        // A palette's specular, the one channel such a part type lists (`CjsPaperDollColorizedSource.js:
                        // 189-196`): the map through the zone map, inside the detail's alpha, in the specular colours.
                        textures.zone = zone.path;
                        textures.mask = diffuse.path;
                        layerColours = colours === null ? null : colours.specularColors;
                    }
                    // A covered map draws through the diffuse when it draws with its own role's operation.
                    if (operation === role.operation && role.covered && !partType.uncovered && coverage !== "") textures.coverage = coverage;
                    const layer = CjsAvatarSources.layer(target, output, role.property, drawn, textures, layerColours, CjsAvatarSources.getWeight(partData, partType));
                    layer.pattern = pattern;
                    layers.push(layer);
                }
            }
        }
        return layers;
    }

    /**
     * The base layer of every output of the targets, each drawn first into its output with the output's
     * `baseOperation`, as its `baseType` says: a copy of the foundation's map of the output's region and channel
     * (`foundation`), of the other output its `base` names (`output`: the layer `reads` it), or of the texture path its
     * `base` names (`path`). A foundation base the foundation has no map for is logged and left out. An output with no
     * base (`none`) or whose base is a part type (`partType`) has none here: its first layer is drawn first
     * (`getOutputLayer`, `getPartBaseLayers`).
     *
     * Ours: today's composers' bases, read as data: the skin's copy of the foundation diffuse
     * (`CjsPaperDollSkinComposer.js:110`), the surface's of its normal and specular (`CjsPaperDollSurfaceComposer.js:
     * 108-112`), the eyes' of the consumers' maps (`CjsPaperDollEyesComposer.js:91-96`), the head's and body's of the
     * skin output (`CjsPaperDollHeadComposer.js:63-67`, `CjsPaperDollBodyComposer.js:77-81`) and the body's white cut
     * mask (`CjsPaperDollBodyComposer.js:74, 86`).
     * @param {CjsAvatarSourceData} mapData The generic's targets and the foundation's maps.
     * @returns {CjsAvatarLayer[]}
     */
    static getBaseLayers(mapData)
    {
        const layers = [];
        for (const target of mapData.targets)
        {
            for (const output of target.outputs)
            {
                if (!CjsAvatarSources.hasBaseLayer(output)) continue;
                const layer = CjsAvatarSources.layer(target.target, output.region, output.channel, output.baseOperation, {}, null, 1);
                if (output.baseType === CjsAvatarDataOutput.BaseType.foundation)
                {
                    const maps = mapData.foundation[output.region];
                    const path = maps === undefined ? undefined : maps[output.channel];
                    if (path === undefined)
                    {
                        CcpLog.CCP_LOGERR("Avatar sources: the foundation has no %s %s map for the %s output", output.region, output.channel, output.name);
                        continue;
                    }
                    layer.textures.texture = path;
                }
                else if (output.baseType === CjsAvatarDataOutput.BaseType.output) layer.reads = output.base;
                else layer.textures.texture = output.base;
                layers.push(layer);
            }
        }
        return layers;
    }

    /**
     * Whether an output's base is drawn by `getBaseLayers`: its `baseType` is `foundation`, `output` or `path`. A
     * `partType` base is drawn by `getPartBaseLayers`, and `none` is none.
     * @param {import("../data/CjsAvatarDataOutput.js").CjsAvatarDataOutput} output The output's row.
     * @returns {boolean}
     */
    static hasBaseLayer(output)
    {
        const { BaseType } = CjsAvatarDataOutput;
        return output.baseType === BaseType.foundation || output.baseType === BaseType.output || output.baseType === BaseType.path;
    }

    /**
     * The layers of each output whose base is a part type (`baseType` `partType`), from the parts' own layers in bake
     * order: that part's first layer for the output's target, region and channel, drawn with the output's
     * `baseOperation` (with its own where that is ""), then, where the output's `laterParts` says so, every later part's
     * layers for the same target, region and channel. Each is a copy of the part's layer naming the output. An output
     * whose part is not worn has only the later parts' layers.
     *
     * Ours: today's brow row (`CjsPaperDollHeadComposer.js:72-74`): its base is the eyebrows' carrier
     * (`CjsPaperDollColorizedSource.GetCarrier`, `:315-322`) and its layers the head's ready list after the eyebrows
     * (`CjsPaperDollInstance.js:978-980`); and today's targets drawn from one part's own diffuse: a mesh dependant's
     * (`CjsPaperDollBodyComposer.ApplyDependantDiffuse`, `:114-123`, its supplier's `CjsPaperDollMaterialSource.GetDiffuse`,
     * `:391-396`), the hair's scalp (`CjsPaperDollHairSource.DrawMaps`, `:329-330`) and the beard's fur length
     * (`CjsPaperDollBeardSource.DrawLength`, `:62-73`), read as data.
     * @param {CjsAvatarDataTarget[]} targets The composed targets, in binding order.
     * @param {Array<{ name: string, layers: CjsAvatarLayer[] }>} parts Each worn part type's layers, in bake order.
     * @returns {CjsAvatarLayer[]}
     */
    static getPartBaseLayers(targets, parts)
    {
        const layers = [];
        for (const target of targets)
        {
            for (const output of target.outputs)
            {
                if (output.baseType !== CjsAvatarDataOutput.BaseType.partType) continue;
                const drawn = layer => layer.target === target.target && layer.region === output.region && layer.channel === output.channel;

                let after = parts.findIndex(part => part.name === output.base);
                if (after !== -1)
                {
                    const base = parts[after].layers.find(drawn);
                    if (base !== undefined) layers.push({ ...base, operation: output.baseOperation === "" ? base.operation : output.baseOperation, output: output.name });
                }
                else after = parts.length;
                if (!output.laterParts) continue;
                for (const part of parts.slice(after + 1))
                {
                    for (const layer of part.layers) if (drawn(layer)) layers.push({ ...layer, output: output.name });
                }
            }
        }
        return layers;
    }

    /**
     * The neutral layer of each output marked `neutral` that an area samples and that no layer handed draws into (its
     * part has no map for its channel): the generic's `neutralLayers` texture for the output's channel, drawn with
     * `neutralOperation` over the whole output (the operation's region is the texture's, a flat colour's whole), naming
     * the output. An output a layer draws into takes that layer over its clear, and no neutral.
     *
     * Ours: today's hair maps, scalp and private accessory targets, which draw the part's layer for the channel, else
     * the neutral one (`hair?.[key] || this._neutral[key]` and `head ? head.DiffuseMap : this._neutral.DiffuseMap`,
     * `CjsPaperDollHairSource.js:326, 329`; `layer?.[channel] || next.material.neutral[channel]`,
     * `CjsPaperDollInstance.js:2327`), each over today's clear (`CjsPaperDollCompositor.clear`, `:844`), the neutral
     * layers being `CjsPaperDollCompositor.NeutralLayers` (`CjsPaperDollCompositor.js:723-730`), read as data.
     * @param {CjsAvatarDataTarget[]} targets The composed targets, in binding order.
     * @param {Array<{ name: string, value: string }>} neutralLayers The neutral texture by channel.
     * @param {string} operation The operation a neutral layer draws with.
     * @param {CjsAvatarLayer[]} layers Every layer handed to the compositor.
     * @param {Set<string>} sampled The names of the outputs a built area samples.
     * @returns {CjsAvatarLayer[]}
     */
    static getNeutralLayers(targets, neutralLayers, operation, layers, sampled)
    {
        const drawn = new Set();
        for (const layer of layers) drawn.add(CjsAvatarSources.getOutputName(targets, layer));

        const neutral = [];
        for (const target of targets)
        {
            for (const output of target.outputs)
            {
                if (!output.neutral || !sampled.has(output.name) || drawn.has(output.name)) continue;
                const texture = neutralLayers.find(entry => entry.name === output.channel).value;
                const layer = CjsAvatarSources.layer(target.target, output.region, output.channel, operation, { texture }, null, 1);
                layer.output = output.name;
                neutral.push(layer);
            }
        }
        return neutral;
    }

    /**
     * The name of the output a layer draws into, as the compositor places it (`CjsAvatarCompositor.compose`): the one it
     * names, else the first, in binding order, whose target, region and channel it names; "" for none.
     * @param {CjsAvatarDataTarget[]} targets The composed targets, in binding order.
     * @param {CjsAvatarLayer} layer The layer.
     * @returns {string}
     */
    static getOutputName(targets, layer)
    {
        if (layer.output !== "") return layer.output;
        for (const target of targets)
        {
            if (target.target !== layer.target) continue;
            const output = target.outputs.find(value => value.region === layer.region && value.channel === layer.channel);
            if (output !== undefined) return output.name;
        }
        return "";
    }

    /**
     * The first layer of an output with no base (`baseType` `none`), drawn with its `baseOperation` from the textures and
     * colours given: the eyelashes' composed map.
     *
     * Ours: today's `CjsPaperDollHeadComposer.composeLashes` (`:126-140`), its target an output row.
     * @param {CjsAvatarDataTarget[]} targets The composed targets, in binding order.
     * @param {string} name The output's name.
     * @param {Object<string, string>} textures The textures by role.
     * @param {Array<?Float32Array>|null} colours The colours of areas 1 to 3.
     * @returns {CjsAvatarLayer}
     * @throws {Error} For a name no output row has.
     */
    static getOutputLayer(targets, name, textures, colours)
    {
        for (const target of targets)
        {
            const output = target.outputs.find(value => value.name === name);
            if (output === undefined) continue;
            const layer = CjsAvatarSources.layer(target.target, output.region, output.channel, output.baseOperation, textures, colours, 1);
            layer.output = name;
            return layer;
        }
        throw new Error("No composed output " + name);
    }

    /**
     * The layer of a projected part: its zone map (the item's map whose role draws into a channel without an operation of
     * its own) colourised over the bake of its projection, drawn with the operation its channel takes (the part type's
     * `channelOperations`) into the part type's target for its region. None, logged, for an item with no projection, no
     * zone map, or a projection that is not of the part type's `projectionMode` or not enabled for the head, and for a
     * part type with no target for its region and the zone map's channel. The bake
     * carries the bake effect, the target's size and clear colour from the part type, the projection's textures and the
     * part type's own (`bakeTextures`), and its parameters: the part type's `bakeVectors` and `bakeFloats`, then the
     * projection's values packed as the part type's rows say (`getBake`).
     *
     * Ours: today's `CjsPaperDollProjectionSource` (`:110-145, 187-194`) and Graphene's `tattoos.js` (`:46-76`), whose
     * packing is derived from the shipped shader's DXBC (`character-graphene-demo.md:2830-2832`).
     * @param {CjsAvatarPart} partData The part's settings.
     * @param {CjsAvatarDataPartType} partType The part type's rules.
     * @param {CjsAvatarSourceData} mapData The catalogue's answers and the generic's targets.
     * @returns {CjsAvatarLayer[]}
     */
    static getProjectedLayers(partData, partType, mapData)
    {
        const decal = mapData.maps.projectedDecal, region = partType.regions[0];
        const zone = CjsAvatarSources.one(mapData.maps.roles, role => role.region === region.value && role.operation === "" && role.inputOf === "");
        if (decal === null || zone === null)
        {
            CcpLog.CCP_LOGERR("Avatar sources: the %s item has no projection or no zone map", partType.name);
            return [];
        }
        if (decal.mode !== partType.projectionMode || !decal.headEnabled)
        {
            CcpLog.CCP_LOGERR("Avatar sources: the projection %s is not one the %s part type draws", decal._pdpID, partType.name);
            return [];
        }

        const target = CjsAvatarSources.getTarget(partType, mapData.targets, region.name, zone.property);
        if (target === "")
        {
            CcpLog.CCP_LOGERR("Avatar sources: the %s part type has no target with a %s %s output", partType.name, region.name, zone.property);
            return [];
        }
        const colours = CjsAvatarSources.getColours(partData, partType, mapData.palettes);
        const operation = partType.channelOperations.find(entry => entry.name === zone.property).value;
        const layer = CjsAvatarSources.layer(target, region.name, zone.property, operation, { zone: zone.path }, colours === null ? null : colours.colors, 1);
        layer.bake = CjsAvatarSources.getBake(partType, decal);
        return [ layer ];
    }

    /**
     * What the tattoo bake draws for a projection (`getProjectedLayers`), by the part type's rows: each of its
     * `bakeDecalTextures` the projection's path field (`value`) by parameter (`name`), then its own `bakeTextures`; its
     * `bakeVectors` and `bakeFloats`, then each vector parameter its `bakeDecalValues` pack, each row adding a
     * projection field (`field`, a flag as 1 or 0) times its `weight` to one component (the rest 0), then each of its
     * `bakeDecalFloats` the projection's field (`value`) by parameter (`name`).
     * @param {CjsAvatarDataPartType} partType The part type's rules.
     * @param {CjsProjectedDecal} decal The projection.
     * @returns {CjsAvatarBake}
     */
    static getBake(partType, decal)
    {
        const textures = {};
        for (const entry of partType.bakeDecalTextures) textures[entry.name] = decal[entry.value];
        for (const entry of partType.bakeTextures) textures[entry.name] = entry.value;

        const parameters = {}, packed = {};
        for (const entry of partType.bakeVectors) parameters[entry.name] = Array.from(entry.value);
        for (const entry of partType.bakeFloats) parameters[entry.name] = entry.value;
        for (const row of partType.bakeDecalValues)
        {
            if (packed[row.parameter] === undefined) packed[row.parameter] = [ 0, 0, 0, 0 ];
            packed[row.parameter][row.component] += Number(decal[row.field]) * row.weight;
        }
        Object.assign(parameters, packed);
        for (const entry of partType.bakeDecalFloats) parameters[entry.name] = decal[entry.value];

        return { effect: partType.bakeEffect, size: Array.from(partType.bakeSize), clearColor: Array.from(partType.bakeClearColor), textures, parameters };
    }

    /**
     * A part's colours: its own, when it gives them (`customColors`); else its palette's, for the areas the palette
     * sets, the part type's default colours standing for the rest; else its part type's default colours; else none.
     * Specular colours follow the same order.
     *
     * Ours: today's `CjsCharacterLibraryManager.ResolveColors` (`CjsCharacterLibraryManager.js:552-579`), with the
     * neutral grey the colourised sources start from (`CjsPaperDollColorizedSource.js:65-68`,
     * `CjsPaperDollEyesComposer.js:12`) now the part type's default colours.
     * @param {CjsAvatarPart} partData The part's settings.
     * @param {CjsAvatarDataPartType} partType The part type's rules.
     * @param {CjsAvatarPaletteData} palettes The catalogue's palette answer for the part's item.
     * @returns {{ colors: Array<?Float32Array>, specularColors: Array<?Float32Array> }|null}
     */
    static getColours(partData, partType, palettes)
    {
        if (partData.customColors)
        {
            return {
                colors: [ partData.color1, partData.color2, partData.color3 ].map(color => Float32Array.from(color)),
                specularColors: [ partData.specularColor1, partData.specularColor2, partData.specularColor3 ].map(color => Float32Array.from(color))
            };
        }

        const defaults = partType.defaultColors.map(color => Float32Array.from(color));
        if (palettes.palette === "" && defaults.length === 0) return null;

        const colors = [ null, null, null ], specularColors = [ null, null, null ];
        for (let i = 0; i < 3; i++)
        {
            colors[i] = palettes.colors[i] ?? defaults[i] ?? null;
            specularColors[i] = palettes.specularColors[i] ?? defaults[i] ?? null;
        }
        return { colors, specularColors };
    }

    /**
     * The weight a part's layers draw at: its own for a weighted part type, else full.
     * @param {CjsAvatarPart} partData The part's settings.
     * @param {CjsAvatarDataPartType} partType The part type's rules.
     * @returns {number}
     */
    static getWeight(partData, partType)
    {
        return partType.weighted ? partData.weight : 1;
    }

    /**
     * The first of a part type's targets, in the generic's binding order, with an output for a region and channel; ""
     * for none.
     * @param {CjsAvatarDataPartType} partType The part type's rules.
     * @param {CjsAvatarDataTarget[]} targets The composed targets, in binding order.
     * @param {string} region The output's region.
     * @param {string} channel The output's channel.
     * @returns {string}
     */
    static getTarget(partType, targets, region, channel)
    {
        for (const target of targets)
        {
            if (!partType.targets.includes(target.target)) continue;
            if (target.outputs.some(output => output.region === region && output.channel === channel)) return target.target;
        }
        return "";
    }

    /**
     * The one role among roles that matches, or null.
     * @param {CjsAvatarMapRole[]} roles The roles.
     * @param {function(CjsAvatarMapRole): boolean} match The test.
     * @returns {CjsAvatarMapRole|null}
     * @throws {Error} For more than one match (`CjsCharacterTextureRoles.one`).
     */
    static one(roles, match)
    {
        const found = roles.filter(match);
        if (found.length > 1) throw new Error("Ambiguous paper doll maps " + found.map(role => role.path).join(", "));
        return found.length === 0 ? null : found[0];
    }

    /**
     * A layer record.
     * @param {string} target The target.
     * @param {string} region The region.
     * @param {string} channel The channel.
     * @param {string} operation The operation.
     * @param {Object<string, string>} textures The textures by role.
     * @param {Array<?Float32Array>|null} colours The colours.
     * @param {number} weight The weight.
     * @returns {CjsAvatarLayer}
     */
    static layer(target, region, channel, operation, textures, colours, weight)
    {
        return { target, region, channel, operation, textures, colours, weight, bake: null, pattern: null, reads: "", output: "" };
    }

}
