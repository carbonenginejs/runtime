import * as CcpLog from "#logging";
import { CjsAvatarSources } from "../compose/CjsAvatarSources.js";
import { CjsAvatarNextPartData } from "./CjsAvatarNextPartData.js";
import { CjsAvatarRules } from "../CjsAvatarRules.js";
import { CjsAvatarNextFoundation } from "./CjsAvatarNextFoundation.js";
import { partSets, itemAs } from "./copyItem.js";
import { CjsAvatarModelData } from "../CjsAvatarModelData.js";
import { CjsAvatarNextLibraryBuilder } from "./CjsAvatarNextLibraryBuilder.js";
import { CjsAvatarFactory } from "../CjsAvatarFactory.js";
import { CjsAvatar } from "../CjsAvatar.js";
import { normalizeResPath } from "#utils/path";
import { CjsCharacterTextureRoles } from "../data/CjsCharacterTextureRoles.js";
import { blue } from "#blue";
import { TriBatchType } from "#consts/graphics";
import { vec4 } from "#math/vec4";

/**
 * Internal catalogue reads for the avatar factory's isolated next-library build path.
 * Modelled on: EveSOF::BuildFromDNA (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:179-308)
 * These are temporary build inputs, never another catalogue or persisted record.
 */
export class CjsAvatarNextBuildData
{
    /** Stable identity for this internal, non-graph helper. */
    static className = "CjsAvatarNextBuildData";

    /**
     * Prepares the existing factory build contract for an explicitly selected naked body and lash item.
     * The native copies are detached before setup; the manager's cached authored objects remain untouched.
     * @param {CjsAvatarNextDataMgr} manager The acquisition owner.
     * @param {CjsAvatarDefinition} definition The archetype-only definition.
     * @param {string} eyelashName The selected sex-owned eyelash item name.
     * @param {number} [sceneInputs] The scene inputs the character's holder supplies (`CjsAvatar.SceneInputs`).
     * @returns {Promise<object>} The prepared execution arguments and their rule-input evidence.
     */
    static async fetchNaked(manager, definition, eyelashName, sceneInputs = CjsAvatar.SceneInputs.SCENE_INPUTS_INTERIOR)
    {
        const prepared = await CjsAvatarNextBuildData.fetchNakedRules(manager, definition);
        return CjsAvatarNextBuildData._fetchPrepared(manager, definition, eyelashName, prepared, sceneInputs);
    }

    /**
     * Realizes the common body inputs after the selected catalogue path has settled its actual rules.
     * @param {CjsAvatarNextDataMgr} manager The resource acquisition owner.
     * @param {CjsAvatarDefinition} definition The selected character.
     * @param {string} eyelashName The selected lash item.
     * @param {object} prepared Settled rules and foundation inputs.
     * @param {number} sceneInputs The scene inputs the build draws for (`CjsAvatar.SceneInputs`).
     * @returns {Promise<object>} Arguments for the shared factory execution.
     */
    static async _fetchPrepared(manager, definition, eyelashName, prepared, sceneInputs)
    {
        const library = manager.GetLibrary(), { owner, foundation, rules, archetype } = prepared;
        const generic = CjsAvatarNextBuildData._buildGeneric(library, owner, prepared.data.generic);
        const sex = generic.sexes[0], configuration = CjsAvatarNextBuildData._modelConfiguration(library, owner);
        const native = async path =>
        {
            const source = await manager.LoadSourceData(path);
            if (source === null) return null;
            const values = source.GetValues({ skipGUIDs: true });
            return blue.classes.GetClassRegistration(values._type).type.from(values, { skipInitialize: true });
        };
        const create = async (path, category) =>
        {
            const source = await native(path);
            if (source === null) return null;
            const records = CjsAvatarModelData.getModelAreaData(path, source, category, configuration.generic, configuration.areaShaders, configuration.roles);
            return CjsAvatarFactory.createModel(path, source, records.meshes);
        };
        const modelPath = part => foundation.models.find(row => row.part === part).path;
        const bodyPath = modelPath(foundation.body), headPath = modelPath(foundation.genericHead);
        const source = await native(bodyPath);
        let model = null;
        if (source !== null)
        {
            source.geometryResPath = foundation.skeleton;
            source.meshes.Remove(-1);
            model = blue.classes.CloneTo(source);
        }
        const carriers = [];
        for (const carrier of rules.carriers)
        {
            const path = (await owner.parts.Fetch(carrier.path)).model;
            carriers.push({ carrier, path, model: await create(path, carrier.category), build: true });
        }
        const headSource = await native(headPath), reference = await native(sex.eyeWetReference);
        let eyeWet = null;
        if (headSource !== null && reference !== null)
        {
            const borrow = CjsAvatarModelData.getEyeWetData(sex, TriBatchType[owner.eyes.eyeWetBatch], headPath, headSource, reference), from = borrow.reference;
            const area = reference.visualModel.meshes.find(mesh => mesh.name === from.mesh).GetAreas(from.batchType)[from.area];
            eyeWet = { borrow, effect: blue.classes.CloneTo(area.effect) };
        }
        const brow = foundation.models.find(row => row.part === prepared.data.browCarrier);
        const part = definition.GetPart(archetype), item = await owner[archetype].Fetch(owner[archetype].listing.find(row => row.path === sex.root + part.option).name);
        const parts = new Map([[archetype, { name: archetype, partType: prepared.data.partTypes.get(archetype), part,
            partName: "", option: "", variation: "", model: null, effect: null, layers: [], failure: null,
            source: { maps: null, palettes: null, targets: generic.targetOrder, coverageClears: generic.coverageClears,
                coverageClearOperation: generic.coverageClearOperation, coverageChannel: generic.coverageChannel,
                colorizedOperation: generic.colorizedOperation, colorizedPlainOperation: generic.colorizedPlainOperation,
                patternOperation: generic.patternOperation, foundation: null } }]]);
        const data = { generic, sex, rules, archetype, foundation, sceneInputs,
            supportMaps: Object.fromEntries(generic.garmentSupportMaps.map(name => [name, foundation.supportBindings[name]])),
            parts, layered: new Map(), changed: new Map(generic.buildOrder.map(step => [step, new Set()])), failures: prepared.failures,
            body: { skeleton: foundation.skeleton, path: bodyPath, model, carriers,
                head: { path: headPath, model: await create(headPath, foundation.genericHeadCategory), shown: rules.head.shown, build: true }, eyeWet,
                brow: { path: brow.path, model: await create(brow.path, brow.part.slice(0, brow.part.lastIndexOf("/"))),
                    supportBindings: Object.fromEntries(generic.garmentSupportMaps.map(name => [name, foundation.supportBindings[name]])), part: null, shown: rules.brow.shown, build: true } },
            dependants: generic.meshDependants.map((entry, index) => {
                if (rules.dependants[index].shown) throw new Error("Selected comparison does not prepare a shown mesh dependant: " + entry.path);
                return { entry, shown: false, path: "", model: null, build: true };
            }),
            morphTarget: item.morphTarget.toLowerCase(), defaultMorphs: sex.defaultMorphs.map(row => ({name: row.name.toLowerCase(), value: Math.fround(row.value)})),
            morphCorrections: CjsAvatarModelData.morphCorrections(generic),
            cloth: Object.fromEntries(generic.cloth.map(row => [ normalizeResPath(row.model), row.mesh ])),
            lashes: await CjsAvatarNextBuildData._lashes(library, owner, eyelashName), consumers: new Map() };
        return { data, options: prepared.data.options, archetypeResPath: sex.root + part.option, ruleInputs: prepared.data };
    }

    /**
     * Prepares selected garments using existing layers, native model setup and measured body-copy rules.
     * Failed models or part reads are excluded and rules rerun before common body realization.
     * @param {CjsAvatarNextDataMgr} manager The catalogue and resource owner.
     * @param {CjsAvatarDefinition} definition The named garment outfit.
     * @param {string} eyelashName The selected lash item.
     * @param {number} [sceneInputs] The scene inputs the character's holder supplies (`CjsAvatar.SceneInputs`).
     * @returns {Promise<object>} Shared factory execution inputs with actual failures and measured rule inputs.
     */
    static async fetchWearable(manager, definition, eyelashName, sceneInputs = CjsAvatar.SceneInputs.SCENE_INPUTS_INTERIOR)
    {
        const prepared = await CjsAvatarNextBuildData.fetchRules(manager, definition);
        const { owner, data, items, failures } = prepared, library = manager.GetLibrary();
        const configuration = CjsAvatarNextBuildData._modelConfiguration(library, owner);
        const models = new Map(), reads = new Map();
        const load = async path =>
        {
            if (path === "") return null;
            if (!models.has(path)) models.set(path, await manager.LoadSourceData(path));
            return models.get(path);
        };
        const carrierModels = new Map();
        for (const carrier of data.carriers)
        {
            const path = (await owner.parts.Fetch(carrier.path)).model;
            carrierModels.set(carrier.path, path);
            await load(path);
        }
        // Match the existing factory's LoadModels phase before its later part-source reads.
        // A later read failure does not reopen this acquisition phase for newly revealed parts.
        for (;;)
        {
            prepared.rules = CjsAvatarRules.apply(definition, data, failures.map(row => row.name));
            let failed = false;
            for (const step of data.generic.buildOrder) for (const name of step.partTypes)
            {
                if (name === prepared.archetype || !prepared.rules.parts.includes(name)) continue;
                if (step.partEffects) throw new Error("Selected comparison does not prepare part effects: " + name);
                const item = items.get(name), model = step.partModels ? await load(item.model) : null;
                if ((item.model !== "" && step.partModels && model === null) || (item.model === "" && step.partModels && step.partModelRequired))
                {
                    failures.push({name, path:item.model, read:false});
                    failed = true;
                }
            }
            if (!failed) break;
        }
        // Snapshot completed acquisitions at the LoadModels/read boundary, including earlier builds on this manager.
        // Never await a pending or fetch an unrequested suppressed model during the later read-failure walk.
        for (const item of items.values())
        {
            const loaded = manager._FindLoadedSourceData(item.model);
            if (loaded !== null) models.set(item.model, loaded);
        }
        for (;;)
        {
            prepared.rules = CjsAvatarRules.apply(definition, data, failures.map(row => row.name));
            let failed = false;
            for (const step of data.generic.buildOrder) for (const name of step.partTypes)
            {
                if (name === prepared.archetype || !prepared.rules.parts.includes(name) || reads.has(name)) continue;
                if (step.partEffects) throw new Error("Selected comparison does not prepare part effects: " + name);
                const item = items.get(name), model = step.partModels ? models.get(item.model) ?? null : null;
                if ((item.model !== "" && step.partModels && model === null) || (item.model === "" && step.partModels && step.partModelRequired))
                {
                    failures.push({name, path: item.model, read: false}); failed = true; continue;
                }
                try
                {
                    const selected = { ...prepared, rules: { ...prepared.rules, parts: [name] } };
                    const read = (await CjsAvatarNextBuildData.fetchPartSources(manager, definition, selected)).get(name);
                    if (model !== null)
                    {
                        const values = model.GetValues({ skipGUIDs: true });
                        const copy = blue.classes.GetClassRegistration(values._type).type.from(values, { skipInitialize: true });
                        const areas = CjsAvatarModelData.getModelAreaData(item.model, copy, owner[name].folder, configuration.generic, configuration.areaShaders, configuration.roles);
                        read.model = CjsAvatarFactory.createModel(item.model, copy, areas.meshes);
                    }
                    reads.set(name, read);
                }
                catch (error)
                {
                    if (owner[name].partFailure !== CjsAvatarNextPartData.PartFailure.SKIP) throw error;
                    failures.push({name, path: owner.foundation.root + data.options.get(name).path, read: true});
                    CcpLog.CCP_LOGERR("Avatar comparison: %s could not be prepared: %s", name, error.message);
                    failed = true;
                }
            }
            if (!failed) break;
        }
        const owners = [];
        for (const step of data.generic.buildOrder) if (step.partModels) for (const name of step.partTypes)
            if (items.has(name)) owners.push({owner:name, model:items.get(name).model});
        for (const carrier of data.carriers) if (carrier.garment) owners.push({owner:carrier.path, model:carrierModels.get(carrier.path)});
        for (const pair of owners)
        {
            if (!models.has(pair.model) || models.get(pair.model) === null) continue;
            for (const carrier of data.carriers.filter(row => !row.garment))
            {
                const carrierModel = carrierModels.get(carrier.path), model = models.get(carrierModel);
                if (model === null || model === undefined) continue;
                const share = await CjsAvatarModelData.measureMeshCopy(models.get(pair.model), model,
                    path => manager.LoadRawGeometry(path), data.generic.meshCopyPositionScale);
                data.copies.push({...pair, carrier:carrier.path, carrierModel, share});
            }
        }
        prepared.rules = CjsAvatarRules.apply(definition, data, failures.map(row => row.name));
        const result = await CjsAvatarNextBuildData._fetchPrepared(manager, definition, eyelashName, prepared, sceneInputs);
        for (const [name, read] of reads) if (prepared.rules.parts.includes(name)) result.data.parts.set(name, read);
        return result;
    }

    /**
     * Prepares visible selected garments' layers from their typed maps and colours.
     * This comparison door uses authored item colours; consumer palette overrides remain outside this slice.
     * @param {CjsAvatarNextDataMgr} manager The catalogue owner.
     * @param {CjsAvatarDefinition} definition The selected outfit.
     * @param {object} prepared The result of fetchRules.
     * @returns {Promise<Map<string,object>>} Part inputs for the unchanged garment build class.
     */
    static async fetchPartSources(manager, definition, prepared)
    {
        const library = manager.GetLibrary(), generic = prepared.data.generic;
        const roles = CjsAvatarNextLibraryBuilder.textureRoles(library.generic), result = new Map();
        for (const name of prepared.rules.parts)
        {
            if (name === prepared.archetype) continue;
            const part = definition.GetPart(name), item = prepared.items.get(name), set = prepared.owner[name];
            if (set.maps !== CjsAvatarNextPartData.Maps.GARMENT) throw new Error("Wearable comparison requires garment maps: " + name);
            if (part.palette !== "" || part.secondaryPalette !== "" || part.colorVariation !== "")
                throw new Error("Wearable comparison uses the item's typed colours: " + name);
            const maps = { roles: [], skipped: [], projectedDecal: null };
            for (const map of item.maps)
            {
                let selected = null;
                for (const tier of CjsCharacterTextureRoles.tierOrder())
                {
                    const found = map.tiers.find(row => row.tier === tier.replace(/^_/u, ""));
                    if (found !== undefined) { selected = found; break; }
                }
                if (selected === null) throw new Error("No requested garment map tier: " + name + "/" + map.role);
                const role = roles.table[map.role];
                maps.roles.push({path: selected.path, family: "", region: map.region, suffix: map.role,
                    tier: selected.tier === "" ? "" : "_" + selected.tier,
                    property: role.property, operation: role.operation, inputOf: role.inputOf, plan: role.plan, covered: role.covered});
            }
            const color = item.palette === "" ? item.color : await library.palettes.Fetch(item.palette);
            const palettes = {palettes: [], palette: color === null ? "" : color.name, colors: [null, null, null], specularColors: [null, null, null], pattern: null};
            if (color !== null)
            {
                const areas = library.generic.paletteAreas.find(row => color.name.endsWith(row.name)).value;
                for (let i = 0; i < 3; i++) if (areas[i] !== 0)
                {
                    palettes.colors[i] = vec4.clone(color["color" + (i + 1)]); // alloc: the build data's own copy, made once a build
                    palettes.specularColors[i] = vec4.clone(color["specularColor" + (i + 1)]); // alloc: the build data's own copy, made once a build
                }
                if (color.pattern !== "")
                {
                    const pattern = await library.patterns.Fetch(color.pattern);
                    // An unset pointer (null) passes on as null, as an unset value did before the pointers.
                    const value = data => data === null ? null : data.value;
                    palettes.pattern = {map: pattern.layer1.textureResFilePath,
                        colours: [value(color.patternColor1), value(color.patternColor2), value(color.patternColor3)],
                        areas: [value(color.patternAreaColor2), value(color.patternAreaColor3)], transform: value(color.patternTransform), rotation: value(color.patternRotation)};
                }
            }
            const where = prepared.data.options.get(name), partType = prepared.data.partTypes.get(name);
            const source = { maps, palettes, targets: generic.targetOrder, coverageClears: generic.coverageClears,
                coverageClearOperation: generic.coverageClearOperation, coverageChannel: generic.coverageChannel,
                colorizedOperation: generic.colorizedOperation, colorizedPlainOperation: generic.colorizedPlainOperation,
                patternOperation: generic.patternOperation, foundation: null };
            result.set(name, {name, partType, part, partName: where.base, option: prepared.owner.foundation.root + where.path,
                variation: where.variation, model: null, effect: null, layers: CjsAvatarSources.getLayers(part, partType, source),
                effects: set.effects.map(row => ({name: row.effect, value: row.replacement})), source, failure: null});
        }
        return result;
    }

    /**
     * Presents moved class rules under the existing build classes' input names, without changing shared data.
     * @param {CjsAvatarNextLibrary} library Shared configuration.
     * @param {CjsAvatarNextLibrarySex} owner The chosen sex.
     * @param {object} rules The prepared rule-engine generic view.
     * @returns {object} The body build's generic view.
     */
    static _buildGeneric(library, owner, rules)
    {
        const foundation = library.generic.foundation, outputBindings = [], seen = new Set();
        const holders = [foundation, ...partSets(owner)];
        for (const set of partSets(owner)) for (const value of Object.values(set))
            if (itemAs(value, "CjsAvatarNextDataMeshDependant") !== null) holders.push(value);
        for (const holder of holders) if (holder.outputBindings !== undefined) for (const row of holder.outputBindings)
        {
            const value = { consumer: row.consumer, parameter: row.parameter, output: row.output }, key = JSON.stringify(value);
            if (!seen.has(key)) { outputBindings.push(value); seen.add(key); }
        }
        return { ...rules, outputBindings,
            bodyMaps: foundation.bodyMaps, bodyEffects: foundation.effects.map(row => ({name: row.effect, value: row.replacement})),
            headSupportMaps: foundation.headSupportMaps.map(row => row.str), browMaps: owner.eyebrows.browMaps.map(row => row.str),
            eyeMaps: owner.eyes.eyeMaps.map(row => ({name: row.name, value: row.resFilePath})), eyeRegion: owner.eyes.eyeRegion,
            lashMaps: owner.eyelashes.lashMaps, eyelashOutput: owner.eyelashes.output,
            cutMaskClipValue: foundation.cutMaskClipValue, cutMaskClipResource: foundation.cutMaskClipResource,
            cutMaskClipInfluence: foundation.cutMaskClipInfluence, cutMaskClipAbove: foundation.cutMaskClipAbove,
            cutMaskClipParameter: foundation.cutMaskClipParameter, shellsDraw: foundation.shellsDraw,
            backingCutoutParameter: foundation.backingCutoutParameter, backingCutoutAlpha: foundation.backingCutoutAlpha,
            archetypeMorphPattern: owner.archetype.archetypeMorphPattern };
    }

    /**
     * Reads selected-quality lash maps and the existing default-palette/area rule from a typed lash item.
     * @param {CjsAvatarNextLibrary} library The shared palettes and tier rules.
     * @param {CjsAvatarNextLibrarySex} owner The selected sex owner.
     * @param {string} name The explicit lash item name.
     * @returns {Promise<object>} Map paths and nullable colour vectors for the body builder.
     */
    static async _lashes(library, owner, name)
    {
        const set = owner.eyelashes, item = await set.Fetch(name), maps = {};
        for (const rule of set.eyelashMaps)
        {
            const words = rule.value.split("_"), role = words.pop(), region = words.pop();
            const candidates = item.maps.filter(map => map.role === role && map.region === region);
            if (candidates.length !== 1) throw new Error("Incomplete or ambiguous eyelash maps for " + name);
            let path = "";
            for (const tier of CjsCharacterTextureRoles.tierOrder())
            {
                const found = candidates[0].tiers.find(row => row.tier === tier.replace(/^_/u, ""));
                if (found !== undefined) { path = found.path; break; }
            }
            if (path === "") throw new Error("No requested eyelash map tier for " + name);
            maps[rule.name] = path;
        }
        const colors = [null, null, null];
        let chosen = null;
        for (const name of library.generic.defaultPalettes)
        {
            const found = item.offeredPalettes.find(row => row.name === name);
            if (found !== undefined && chosen === null) chosen = found;
        }
        const color = chosen === null ? null : chosen.palette === "" ? chosen.color : await library.palettes.Fetch(chosen.palette);
        const areas = chosen === null ? null : library.generic.paletteAreas.find(row => chosen.name.endsWith(row.name)).value;
        for (let i = 0; i < set.numColorAreas; i++)
            if (chosen === null) colors[i] = vec4.clone(set.colors[i]); // alloc: the lash colours' own copy, made once a build
            else if (areas[i] !== 0) colors[i] = vec4.clone(color["color" + (i + 1)]); // alloc: the lash colours' own copy, made once a build
        return { maps, colors };
    }

    /**
     * Reads native model areas against next-owned configuration before any model is realized.
     * Native objects still load through the catalogue manager; no old catalogue supplies data.
     * @param {CjsAvatarNextDataMgr} manager The acquisition owner.
     * @param {object} prepared The result of fetchNakedRules.
     * @returns {Promise<object[]>} Per-role model paths, categories and their effect-area inputs.
     */
    static async fetchModelInputs(manager, prepared)
    {
        const library = manager.GetLibrary(), owner = prepared.owner;
        const { generic, roles, areaShaders } = CjsAvatarNextBuildData._modelConfiguration(library, owner);
        const inputs = prepared.foundation.models.map(row => ({ role: row.part, path: row.path, category: row.part.slice(0, row.part.lastIndexOf("/")) }));
        for (const carrier of prepared.data.carriers)
        {
            const item = await owner.parts.Fetch(carrier.path);
            inputs.push({ role: carrier.path, path: item.model, category: carrier.category });
        }
        const rows = [];
        for (const input of inputs)
        {
            const model = await manager.LoadSourceData(input.path);
            rows.push({ ...input, areas: model === null ? null : CjsAvatarModelData.getModelAreaData(input.path, model, input.category, generic, areaShaders, roles) });
        }
        return rows;
    }

    /**
     * Restores category scope from the rule owner for the unchanged area-value resolver.
     * Foundation area rules apply to its body carriers; head defaults remain the shader's defaults.
     * @param {CjsAvatarNextLibrary} library The shared rules.
     * @param {CjsAvatarNextLibrarySex} owner The selected sex's sets.
     * @returns {object} Detached shader declarations, texture roles and compiled rules.
     */
    static _modelConfiguration(library, owner)
    {
        const shared = library.generic, foundation = shared.foundation;
        const generic = { ...shared, areaShaders: shared.areaShaders.map(shader => ({ ...shader, rules: Array.from(shader.rules) })) };
        const append = (holder, categories) =>
        {
            for (const rule of holder.areaRules)
            {
                const shader = generic.areaShaders.find(row => row.shader === rule.shader);
                shader.rules.push({ categories: categories.map(str => ({ str })), batches: rule.batches, regions: rule.regions, parameters: rule.parameters });
            }
        };
        const categories = new Set(foundation.bodyCarriers.map(row => row.path.slice(0, row.path.lastIndexOf("/"))));
        for (const row of foundation.bodyCarriers) for (const category of row.dependants) categories.add(category.str);
        for (const category of foundation.bodyCarrierGarmentDependants) categories.add(category.str);
        append(foundation, Array.from(categories));
        for (const set of partSets(owner))
        {
            if (set.areaRules !== undefined) append(set, [ set.folder ]);
            for (const value of Object.values(set))
            {
                const dependant = itemAs(value, "CjsAvatarNextDataMeshDependant");
                if (dependant !== null) append(dependant, [ dependant.path.slice(0, dependant.path.lastIndexOf("/")) ]);
            }
        }
        const roles = CjsAvatarNextLibraryBuilder.textureRoles(generic);
        roles.atlas = Object.fromEntries(generic.textureAtlas.map(row => [ row.name, Array.from(row.value) ]));
        roles.atlasTolerance = generic.textureAtlasTolerance;
        return { generic, roles, areaShaders: CjsAvatarModelData.areaShaderData(generic, roles) };
    }

    /**
     * Reads the naked comparison's rule inputs from materialized next-owned records.
     * The existing rule engine still determines carrier visibility, dependant states and fitting.
     * @param {CjsAvatarNextDataMgr} manager The catalogue's acquisition owner.
     * @param {CjsAvatarDefinition} definition The comparison definition, with its archetype only.
     * @returns {Promise<object>} Foundation, rule inputs and the actual rule result.
     */
    static async fetchNakedRules(manager, definition)
    {
        const owner = manager.GetLibrary()[definition.sex];
        for (const name of definition.GetPartTypeNames())
            if (itemAs(owner[name], "CjsAvatarNextPartDataArchetype") === null && CjsAvatarRules.hasOption(definition.GetPart(name)))
                throw new Error("Naked comparison does not prepare selected wearable " + name);
        return CjsAvatarNextBuildData.fetchRules(manager, definition);
    }

    /**
     * Supplies selected typed items and their supporting metadata to the existing paper doll rules.
     * Model-copy measurements follow native acquisition; this initial rule pass has no measured pairs.
     * @param {CjsAvatarNextDataMgr} manager The acquisition owner.
     * @param {CjsAvatarDefinition} definition The selected named options.
     * @returns {Promise<object>} Foundation, rule inputs, selected items and actual acquisition failures.
     */
    static async fetchRules(manager, definition)
    {
        const library = manager.GetLibrary(), owner = library[definition.sex], shared = library.generic;
        const sets = partSets(owner), entries = Object.entries(owner).filter(([ , value ]) => sets.includes(value));
        const names = new Map(entries.map(([ name, set ]) => [ set.part, name ]));
        const archetype = entries.find(([ , set ]) => itemAs(set, "CjsAvatarNextPartDataArchetype") !== null)[0];
        const part = definition.GetPart(archetype);
        const entry = owner[archetype].listing.find(row => row.path === owner.foundation.root + part.option);
        if (entry === undefined) throw new Error("Unknown archetype " + part.option);
        await manager.LoadFoundationData(owner, entry.name);
        await manager.LoadBodyData(owner);
        const foundation = await CjsAvatarNextFoundation.fetch(library, owner, entry.name);

        const groups = [], seen = new Set(), meshDependants = [];
        for (const [ name, set ] of entries)
        {
            if (set.exclusiveWith !== undefined)
            {
                const group = entries.filter(([ other, value ]) => other === name || set.exclusiveWith.includes(value.part)).map(([ other ]) => other);
                const key = group.join("/");
                if (!seen.has(key)) { groups.push({ members: group.map(str => ({ str })) }); seen.add(key); }
            }
            for (const value of Object.values(set))
            {
                const dependant = itemAs(value, "CjsAvatarNextDataMeshDependant");
                if (dependant === null) continue;
                meshDependants.push({ path: dependant.path, owner: name, diffuseOwner: dependant.diffuseOwner === 0 ? "" : names.get(dependant.diffuseOwner),
                    state: dependant.state, diffuseSize: [ dependant.diffuseWidth, dependant.diffuseHeight ] });
            }
        }
        const generic = {
            ...shared, sexes: [ { ...owner.foundation, name: definition.sex } ],
            buildOrder: CjsAvatarNextBuildData.buildOrder(shared, owner), exclusiveParts: groups,
            coverExcept: entries.filter(([ , set ]) => set.coversApply === false).map(([ , set ]) => set.folder), meshDependants
        };
        const partTypes = new Map(entries.map(([ name, set ]) => [ name, { ...set, name, category: set.folder, partCategory: set.folder, archetype: name === archetype,
            targets: Object.entries(CjsAvatarNextPartData.Target).filter(([ , flag ]) => (set.targets & flag) !== 0).map(([ key ]) => key),
            defaultColors: set.colors === undefined ? [] : set.colors,
            channelOperations: set.channelOperations === undefined ? [] : set.channelOperations,
            areaConsumers: set.areaConsumers === undefined ? [] : set.areaConsumers } ]));
        const carriers = await CjsAvatarNextBuildData._carriers(owner, shared);
        const brow = foundation.models.filter(row => row.part.startsWith(owner.eyebrows.browSupportPrefix));
        if (brow.length !== 1) throw new Error("Foundation requires one qualified brow support");
        const data = { generic, partTypes, options: new Map(), metadata: new Map(), carriers, covers: new Map(),
            recipeShapes: definition.modifiers.map(row => CjsAvatarNextBuildData._modifier(row, shared.utilityShapeFolder)).filter(row => row.utility),
            copies: [], browCarrier: brow[0].part };
        const items = new Map(), failures = [];
        for (const name of definition.GetPartTypeNames())
        {
            const part = definition.GetPart(name);
            if (name === archetype || !CjsAvatarRules.hasOption(part)) continue;
            if (part.recipePath !== "" || part.recipeVariation !== "") throw new Error("Next comparison requires a named catalogue option: " + name);
            const set = owner[name], entry = set.listing.find(row => row.name === part.option);
            if (entry === undefined) throw new Error("No entry: " + name + "/" + part.option);
            const item = await set.Fetch(entry.name);
            if (item === null)
            {
                data.options.set(name, null);
                failures.push({ name, path: entry.path, read: true });
                continue;
            }
            await manager.LoadWearableData(owner, item);
            items.set(name, item);
            const typePath = entry.path.endsWith(".type") ? entry.path : "";
            data.options.set(name, { path: typePath === "" ? item.folder : typePath.slice(owner.foundation.root.length, typePath.lastIndexOf("/types/")),
                part: item.folder, base: owner.foundation.root + item.folder, variation: item.variation,
                colorVariant: item.color === null ? "" : item.color.name, type: typePath });
        }
        for (const name of owner.parts.ListNames())
        {
            const item = await owner.parts.Fetch(name);
            data.metadata.set(owner.foundation.root + name, CjsAvatarNextBuildData._metadata(item, shared.utilityShapeFolder));
        }
        return { foundation, data, items, failures, rules: CjsAvatarRules.apply(definition, data, failures.map(row => row.name)), archetype, owner };
    }

    /**
     * Reads the nude carriers, their declared sleeves, then garment carriers in category/list order.
     * @param {CjsAvatarNextLibrarySex} owner The materialized sex catalogue.
     * @param {CjsAvatarNextLibraryGeneric} generic The shared carrier declarations.
     * @returns {Promise<object[]>} Existing rule-engine carrier records, with decoded utility weights.
     */
    static async _carriers(owner, generic)
    {
        const rules = generic.foundation, own = rules.bodyCarriers.map(row => row.path), records = new Map();
        const fetch = async name =>
        {
            if (!records.has(name)) records.set(name, await owner.parts.Fetch(name));
            return records.get(name);
        };
        for (const carrier of rules.bodyCarriers)
        {
            const item = await fetch(carrier.path);
            for (const dependency of item.dependants)
                if (carrier.dependants.some(category => dependency.str.startsWith(category.str + "/"))) own.push(dependency.str);
        }
        const paths = new Set(own), garment = rules.bodyCarrierGarmentDependants.map(row => row.str);
        for (const category of garment)
            for (const name of owner.parts.ListNames().filter(name => name.startsWith(category + "/") && name.slice(category.length + 1).indexOf("/") === -1).sort())
                if ((await fetch(name)).model !== "") paths.add(name);
        const categories = [ ...rules.bodyCarriers.flatMap(row => row.dependants.map(value => value.str)), ...garment ];
        const result = [];
        for (const path of paths)
        {
            const item = await fetch(path);
            const modifier = value => CjsAvatarNextBuildData._modifier(value, generic.utilityShapeFolder);
            const decoded = CjsAvatarRules.decodeModifiers({ metadataPath: item.metadataResFilePath,
                dependantModifiers: [ ...item.dependantParts, ...item.shapes.requests ].map(modifier),
                occludesModifiers: [ ...item.occludes.map(row => ({ path: row.str, weight: null })), ...item.shapes.occlusions ].map(modifier) });
            result.push({ part: path, path, category: categories.find(category => path.startsWith(category + "/")) ?? path.slice(0, path.indexOf("/")),
                garment: !own.includes(path), occludes: decoded.occludes, utility: decoded.shapes });
        }
        return result;
    }

    /**
     * Reconstructs the existing rule input from one saved supporting record, retaining absent metadata.
     * @param {CjsAvatarNextFoundationPartItem} item The folder's own content.
     * @param {string} utilityShapeFolder The shared utility folder.
     * @returns {object|null} Decoded metadata or null when the folder has no metadata file.
     */
    static _metadata(item, utilityShapeFolder)
    {
        if (item.metadataResFilePath === "") return null;
        const modifier = row => CjsAvatarNextBuildData._modifier(row, utilityShapeFolder);
        return { metadataPath: item.metadataResFilePath,
            dependantModifiers: [ ...item.dependantParts, ...item.shapes.requests ].map(modifier),
            occludesModifiers: [ ...item.occludes.map(row => ({ path: row.str, weight: null })), ...item.shapes.occlusions ].map(modifier) };
    }

    /**
     * Normalizes one authored modifier for the existing utility-shape decoder.
     * @param {{path:string, weight:?CjsDataDouble}} modifier An authored modifier record, or an occlusion row with a null weight.
     * @param {string} utilityShapeFolder The shared utility folder.
     * @returns {object} The established rule-engine modifier input.
     */
    static _modifier(modifier, utilityShapeFolder)
    {
        const path = modifier.path.toLowerCase(), folder = utilityShapeFolder + "/";
        const normalized = modifier.path.replaceAll("\\", "/").replace(/^\/+|\/+$/gu, "").toLowerCase();
        const modifierPath = normalized.startsWith(folder) && !normalized.split("/").some(segment => !segment || segment === "." || segment === "..") ? normalized : null;
        return { path, weight: modifier.weight === null ? null : modifier.weight.value, utility: path.startsWith(folder), modifierPath,
            targetName: modifierPath === null ? "" : path.slice(path.lastIndexOf("/") + 1) };
    }

    /**
     * Resolves typed steps through their sex-owned sets, preserving declaration and part order.
     * Consecutive parts sharing a build class run together; a later occurrence remains a later step.
     * Explicit non-part steps retain their class. Returned steps and read rows are independent of class rules.
     * @param {CjsAvatarNextLibraryGeneric} generic The shared build declarations.
     * @param {CjsAvatarNextLibrarySex} owner The selected sex's sets.
     * @returns {object[]} The existing factory's ordered build-step inputs.
     */
    static buildOrder(generic, owner)
    {
        const result = [];
        for (const step of generic.buildOrder)
        {
            const groups = [];
            if (step.partTypes.length === 0) groups.push({ buildClass: step.buildClass, partTypes: [] });
            for (const name of step.partTypes)
            {
                const buildClass = owner[name].buildClass;
                let group = groups.at(-1);
                if (group === undefined || group.buildClass !== buildClass)
                {
                    group = { buildClass, partTypes: [] };
                    groups.push(group);
                }
                group.partTypes.push(name);
            }
            for (const group of groups)
            {
                result.push({
                    buildClass: group.buildClass, partTypes: group.partTypes,
                    partModels: step.partModels, partModelRequired: step.partModelRequired, partEffects: step.partEffects,
                    reads: step.reads.map(({ name, value }) => ({ name, value }))
                });
            }
        }
        return result;
    }
}
