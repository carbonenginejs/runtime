import { normalizeResourcePath, normalizeResPath } from "#utils/path";
import { Tr2IntSkinnedObject } from "../trinity/interior/Tr2IntSkinnedObject.js";
import { TriBatchType } from "#consts/graphics";
import { BeClasses } from "#exposure/registry";
import { Tr2Effect } from "../../trinity/shader/Tr2Effect.js";
import { TriTextureParameter } from "../../trinity/shader/parameter/TriTextureParameter.js";
import { Tr2Vector4Parameter } from "../../trinity/shader/parameter/Tr2Vector4Parameter.js";
import { Tr2FloatParameter } from "../../trinity/shader/parameter/Tr2FloatParameter.js";
import { Tr2SkinnedModel } from "../trinity/trinityCore/Tr2SkinnedModel.js";
import { CjsCharacterTextureRoles } from "./data/CjsCharacterTextureRoles.js";

/**
 * Internal model-area reads shared by the avatar factory's catalogue paths; holds no resources or catalogue state.
 * Modelled on: EveSOFDNA::GetGenericAreaShaderData (trinity/trinity/Eve/SpaceObjectFactory/EveSOFDNA.cpp:613-621)
 * and EveSOF::FillMeshAreaVector (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:816-883).
 */
export class CjsAvatarModelData
{
    /** Stable identity for this internal, non-graph helper. */
    static className = "CjsAvatarModelData";

    /** Batch names used by the authored area rules. */
    static batchNames = Object.fromEntries(Object.entries(TriBatchType).map(([ name, value ]) => [ value, name ]));

    /**
     * Returns the shader file name used by the generic's shader table.
     * @param {string} effectFilePath The effect path.
     * @returns {string} The lower-case file name.
     */
    static shaderName(effectFilePath)
    {
        return effectFilePath.slice(effectFilePath.lastIndexOf("/") + 1).toLowerCase();
    }

    /**
     * Computes only the texture/Vector4 changes needed over the authored effect.
     * @param {object} effect The uninitialized effect.
     * @param {string} category The owning part category.
     * @param {number} batchType The authored batch.
     * @param {string} description The diagnostic source.
     * @param {object} generic Shared area configuration.
     * @param {Map<string,object>} areaShaders Compiled shader defaults and rules.
     * @param {object} roles The texture atlas rules.
     * @returns {object} The prepared values.
     */
    static getEffectSetup(effect, category, batchType, description, generic, areaShaders, roles)
    {
        // A float parameter reads as Carbon's repeated-component Vector4 (AddParameterFloat).
        const authored = { textures: {}, parameters: {} }, floats = new Set(), others = new Set();
        for (const resource of effect.resources)
        {
            const texture = BeClasses.DynamicCast(resource, TriTextureParameter);
            if (texture !== null) authored.textures[texture.name] = texture.resourcePath;
        }
        for (const parameter of effect.parameters)
        {
            const vector = BeClasses.DynamicCast(parameter, Tr2Vector4Parameter), scalar = BeClasses.DynamicCast(parameter, Tr2FloatParameter);
            if (vector !== null) authored.parameters[parameter.name] = Array.from(vector.value);
            else if (scalar !== null)
            {
                const x = scalar.GetValue();
                authored.parameters[parameter.name] = [ x, x, x, x ];
                floats.add(parameter.name);
            }
            else others.add(parameter.name);
        }

        const resolved = CjsAvatarModelData.resolveAreaValues(CjsAvatarModelData.shaderName(effect.effectFilePath), category, batchType, authored, generic, areaShaders, roles);
        const holds = (name, value) => floats.has(name) ? authored.parameters[name][0] === Math.fround(value[0])
            : authored.parameters[name] !== undefined && authored.parameters[name].every((component, index) => component === Math.fround(value[index]));
        const setup = {
            textures: Object.fromEntries(Object.entries(resolved.textures).filter(([ name, value ]) => authored.textures[name] !== value)),
            parameters: Object.fromEntries(Object.entries(resolved.parameters).filter(([ name, value ]) => !holds(name, value)))
        };

        for (const name of Object.keys(setup.parameters))
        {
            if (floats.has(name) || others.has(name)) throw new Error(description + " authors " + name + " as other than a Vector4");
        }
        return { region: resolved.region, setup };
    }

    /**
     * Applies shader defaults, authored values, atlas placement and matching area rules in their existing order.
     * @param {string} shader The shader file name.
     * @param {string} category The owning part category.
     * @param {number} batchType The authored batch.
     * @param {object} provided Authored textures and parameters.
     * @param {object} generic Shared area configuration.
     * @param {Map<string,object>} areaShaders Compiled shader defaults and rules.
     * @param {object} roles The texture atlas rules.
     * @returns {object} The prepared values.
     */
    static resolveAreaValues(shader, category, batchType, provided, generic, areaShaders, roles)
    {
        const data = areaShaders.get(shader);
        if (data === undefined) throw new Error("No generic area shader data for " + shader);

        const textures = { ...data.defaultTextures };
        for (const [ name, path ] of Object.entries(provided.textures)) if (path) textures[name] = path;
        const parameters = {};
        for (const [ name, value ] of Object.entries({ ...data.defaultParameters, ...provided.parameters })) parameters[name] = Array.from(value);

        const placementName = generic.textureAtlasParameter, rect = provided.parameters[placementName];
        const placement = rect === undefined ? null : CjsCharacterTextureRoles.placeInRegion(roles, rect);
        if (placement !== null) parameters[placementName] = placement.transform;

        const batch = CjsAvatarModelData.batchNames[batchType], region = placement === null ? null : placement.region;
        const holds = (list, value) => list.length === 0 || list.includes(value);
        for (const rule of data.rules)
        {
            if (!holds(rule.categories, category) || !holds(rule.batches, batch) || !holds(rule.regions, region)) continue;
            for (const [ name, value ] of Object.entries(rule.parameters)) parameters[name] = Array.from(value);
        }
        return { region, textures, parameters };
    }

    /**
     * Reads each model mesh and area in batch order, preserving its identity and effect setup.
     * @param {string} path The model resource path.
     * @param {object} model The uninitialized native model or effect.
     * @param {string} category The owning part category.
     * @param {object} generic Shared area configuration.
     * @param {Map<string,object>} areaShaders Compiled shader defaults and rules.
     * @param {object} roles The texture atlas rules.
     * @returns {object} The prepared values.
     */
    static getModelAreaData(path, model, category, generic, areaShaders, roles)
    {
        if (BeClasses.DynamicCast(model, Tr2Effect) !== null) return { model: path, meshes: [] };
        const skinned = BeClasses.DynamicCast(model, Tr2SkinnedModel);
        if (skinned === null) throw new Error("Unsupported character model " + path);

        const meshes = [];
        for (const mesh of skinned.meshes)
        {
            const areas = [];
            for (let batchType = 0; batchType < TriBatchType.TRIBATCHTYPE_COUNT_OF_BATCH_TYPES; batchType++)
            {
                for (const area of mesh.GetAreas(batchType))
                {
                    const record = { batchType, name: area.name, index: area.index, count: area.count, shader: "", effect: "", region: null, setup: { textures: {}, parameters: {} } };
                    const effect = area.effect;
                    if (effect !== null)
                    {
                        record.shader = CjsAvatarModelData.shaderName(effect.effectFilePath);
                        record.effect = effect.name;
                        Object.assign(record, CjsAvatarModelData.getEffectSetup(effect, category, batchType, "Area " + area.name + " of " + path, generic, areaShaders, roles));
                    }
                    areas.push(record);
                }
            }
            meshes.push({ name: mesh.name, meshIndex: mesh.meshIndex, geometry: mesh.geometryResPath, areas });
        }
        return { model: path, meshes };
    }

    /**
     * Compiles the generic shader defaults and validates each area-rule batch and region.
     * @param {object} generic Shared shader configuration.
     * @param {object} roles The texture atlas rules.
     * @returns {Map<string,object>} The prepared values.
     */
    static areaShaderData(generic, roles)
    {
        const parameters = list => Object.fromEntries(list.map(parameter => [ parameter.name, Array.from(parameter.value) ]));
        const regions = [ "identity", ...Object.keys(roles.atlas) ], batches = Object.keys(TriBatchType);
        const known = (shader, kind, names, valid) =>
        {
            for (const name of names) if (!valid.includes(name)) throw new Error("Area shader " + shader + " has a rule with an unknown " + kind + " " + name);
            return names;
        };

        const data = new Map();
        for (const shader of generic.areaShaders)
        {
            data.set(shader.shader, {
                defaultTextures: Object.fromEntries(shader.defaultTextures.map(texture => [ texture.name, texture.resFilePath ])),
                defaultParameters: parameters(shader.defaultParameters),
                rules: shader.rules.map(rule => ({
                    categories: rule.categories.map(entry => entry.str),
                    batches: known(shader.shader, "batch", rule.batches.map(entry => entry.str), batches),
                    regions: known(shader.shader, "region", rule.regions.map(entry => entry.str), regions),
                    parameters: parameters(rule.parameters)
                }))
            });
        }
        return data;
    }

    /**
     * Finds the generic head's eye-wet area and the matching reference effect without changing either model.
     * @param {object} facts The selected sex's head/reference declarations.
     * @param {number} batchType The eye-wet batch.
     * @param {string} headPath The generic head model resource path.
     * @param {object} head The uninitialized head model.
     * @param {object} reference The uninitialized character-select object.
     * @returns {object} The two area identities.
     */
    static getEyeWetData(facts, batchType, headPath, head, reference)
    {

        const named = head.meshes.filter(mesh => mesh.name === facts.eyeWetMesh);
        if (named.length !== 1 || named[0].GetAreas(batchType).length === 0) throw new Error("No one eye-wet area " + facts.eyeWetMesh + " in " + headPath);
        const wet = named[0];

        const object = BeClasses.DynamicCast(reference, Tr2IntSkinnedObject);
        if (object === null) throw new Error("The eye-wet reference " + facts.eyeWetReference + " is not a Tr2IntSkinnedObject");
        const geometry = normalizeResourcePath(wet.geometryResPath);
        const matching = object.visualModel.meshes.filter(mesh => mesh.meshIndex === wet.meshIndex && normalizeResourcePath(mesh.geometryResPath) === geometry);
        const area = matching.length === 1 ? matching[0].GetAreas(batchType)[0] : undefined;
        if (area === undefined || area.effect === null) throw new Error("No one eye-wet area of meshIndex " + wet.meshIndex + " in " + facts.eyeWetReference);
        if (object.visualModel.meshes.filter(mesh => mesh.name === matching[0].name).length !== 1) throw new Error("The eye-wet mesh name " + matching[0].name + " is not unique in " + facts.eyeWetReference);

        return {
            head: { model: headPath, mesh: wet.name, batchType, area: 0 },
            reference: { model: facts.eyeWetReference, mesh: matching[0].name, batchType, area: 0 }
        };
    }

    /**
     * Reads and validates the existing morph-correction configuration for the body builder.
     * @param {object} generic Shared morph-correction declarations.
     * @returns {Object<string,object>} Corrections keyed by name.
     */
    static morphCorrections(generic)
    {
        const region = entry => entry.right
            ? { name: entry.name, right: { inner: entry.inner, outer: entry.outer } }
            : { name: entry.name, center: Array.from(entry.center), inner: entry.inner, outer: entry.outer };

        const corrections = {};
        for (const correction of generic.morphCorrections)
        {
            const { mirrorTolerance, seamPrecision, cell, carrySmoothing } = correction;
            if (!(mirrorTolerance > 0 && seamPrecision > 0 && cell > 0 && carrySmoothing > 0)) throw new Error("Morph correction " + correction.name + " needs every tuning number above 0");

            const meshes = {};
            for (const mesh of correction.meshes)
            {
                if (mesh.carry === "" && mesh.mirror.length === 0) throw new Error("Morph correction " + correction.name + " gives mesh " + mesh.name + " neither a carry nor a region");
                meshes[mesh.name] = mesh.carry !== "" ? { carry: mesh.carry } : { mirror: mesh.mirror.map(region) };
            }
            corrections[correction.name] = { model: normalizeResPath(correction.model), morph: correction.morph, meshes, parameters: { mirrorTolerance, seamPrecision, cell, carrySmoothing } };
        }
        return corrections;
    }

    /**
     * Reads and validates the skin weight corrections for the body builder.
     * @param {object} generic Shared weight-correction declarations.
     * @returns {Object<string,object>} Corrections keyed by name.
     */
    static weightCorrections(generic)
    {
        const corrections = {};
        for (const correction of generic.weightCorrections)
        {
            const { mirrorTolerance, cell } = correction;
            if (!(mirrorTolerance > 0 && cell > 0)) throw new Error("Weight correction " + correction.name + " needs every tuning number above 0");
            if (correction.vertices.length === 0) throw new Error("Weight correction " + correction.name + " lists no vertices");
            corrections[correction.name] = { model: normalizeResPath(correction.model), mesh: correction.mesh, vertices: Array.from(correction.vertices), parameters: { mirrorTolerance, cell } };
        }
        return corrections;
    }
    /**
     * Measures the largest named-mesh overlap using the caller's raw geometry acquisition.
     * Unreadable resources and absent mesh indices contribute zero, preserving the existing avatar calculation.
     * @param {object} model The garment's uninitialized model.
     * @param {object} carrier The body carrier's uninitialized model.
     * @param {function(string): Promise<object|null>} readGranny The owning manager's raw resource read.
     * @param {number} scale Bind-position quantization scale.
     * @returns {Promise<number>} The maximum shared-position fraction.
     */
    static async measureMeshCopy(model, carrier, readGranny, scale)
    {
        let share = 0;
        for (const mesh of model.meshes)
        {
            const original = carrier.meshes.find(value => value.name === mesh.name);
            if (original === undefined) continue;
            const [ copy, source ] = await Promise.all([mesh.geometryResPath, original.geometryResPath].map(path => readGranny(path)));
            if (copy === null || source === null) continue;
            const copyMesh = copy.GetGrannyMesh(mesh.meshIndex), sourceMesh = source.GetGrannyMesh(original.meshIndex);
            if (copyMesh === null || sourceMesh === null) continue;
            share = Math.max(share, CjsAvatarModelData.meshCopyShare(copyMesh.vertex.position, sourceMesh.vertex.position, scale));
        }
        return share;
    }

    /**
     * Computes overlap among distinct quantized bind-pose positions.
     * @param {ArrayLike<number>} copy Garment xyz positions.
     * @param {ArrayLike<number>} source Carrier xyz positions.
     * @param {number} scale Position quantization scale.
     * @returns {number} Shared fraction, or zero for an empty garment mesh.
     */
    static meshCopyShare(copy, source, scale)
    {
        const key = (positions, i) => Math.round(positions[i] * scale) + "," + Math.round(positions[i + 1] * scale) + "," + Math.round(positions[i + 2] * scale);
        const keys = new Set(), own = new Set();
        for (let i = 0; i < source.length; i += 3) keys.add(key(source, i));
        for (let i = 0; i < copy.length; i += 3) own.add(key(copy, i));

        let on = 0;
        for (const value of own) if (keys.has(value)) on++;
        return own.size === 0 ? 0 : on / own.size;
    }

}
