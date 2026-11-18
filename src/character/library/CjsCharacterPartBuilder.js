import { CjsGraph } from "../../global/graph/CjsGraph.js";
import { CjsSchema } from "#schema";
import { Tr2SkinnedModel } from "../trinity/trinityCore/Tr2SkinnedModel.js";
import { TriTextureParameter } from "../../trinity/shader/parameter/TriTextureParameter.js";
import { Tr2Vector4Parameter } from "../../trinity/shader/parameter/Tr2Vector4Parameter.js";

/**
 * Builds one inert skinned part from the character library's resolved facts. Model selection, shader rules,
 * colour availability and dependant resolution belong to the library; resource acquisition belongs to resMan.
 * Construction neither initializes resources nor needs a doll, scene or character host.
 * Ours: Carbon has no character wardrobe builder. The native model and parameter shapes remain unchanged.
 */
export class CjsCharacterPartBuilder
{
    static className = "CjsCharacterPartBuilder";

    /**
     * Builds a caller-owned part, preserving its facts and replacing its model values with an inert native model.
     * The caller chooses when to initialize and prepare it before assembly; this method performs no reads.
     * @cjs Applies resolved wardrobe data without introducing resource or character lifetime ownership.
     * @param {object} input The result of CjsCharacterLibraryManager.FetchPartBuildInput.
     * @returns {object} The same fact fields, with model a Tr2SkinnedModel or null for a part without geometry.
     * @throws {TypeError} For a model outside the supported skinned-model contract or incompatible area parameters.
     */
    static Build(input)
    {
        const result = structuredClone(input);
        if (input.model === null) return result;
        // Normal list completion preserves native area/mesh ownership even when initialization is declined.
        const model = CjsSchema.cast(CjsGraph.from(null, input.model, { initialize: false }), Tr2SkinnedModel);
        if (!model) throw new TypeError("A character part requires a Tr2SkinnedModel");
        model.geometryResPath = input.skeleton;
        for (let position = 0; position < input.meshes.length; position++)
        {
            const mesh = model.meshes[position], counts = new Map();
            for (const record of input.meshes[position].areas)
            {
                const index = counts.get(record.batchType) ?? 0;
                counts.set(record.batchType, index + 1);
                if (!record.shader) continue;
                const area = mesh.GetAreas(record.batchType)[index];
                this._ApplyAreaSetup(area.effect, record.setup);
            }
        }
        result.model = model;
        return result;
    }

    /**
     * Returns the same built part as ordinary graph values, with resource references still stored as paths.
     * @cjs Uses the normal graph value writer over inert construction; no initialization, loading or decoding.
     * @param {object} input The result of CjsCharacterLibraryManager.FetchPartBuildInput.
     * @returns {object} Independent part facts and model values, or model null when the part has no geometry.
     */
    static BuildValues(input)
    {
        const result = this.Build(input);
        if (result.model !== null) result.model = CjsGraph.get(result.model, { roundTrip: true, typeTags: true, full: true, persistOnly: false });
        return result;
    }

    /**
     * Wires resolved fields on an inert effect. Live setters notify resources and are deliberately not used here.
     * @cjs Construction applies the library's setup without running the application's live-binding path.
     * @param {object} effect The inert Tr2Effect.
     * @param {{textures: Object<string, string>, parameters: Object<string, ArrayLike<number>>}} setup Final field changes.
     * @returns {void}
     */
    static _ApplyAreaSetup(effect, setup)
    {
        const resources = Array.from(effect.resources), parameters = Array.from(effect.parameters);
        for (const [ name, path ] of Object.entries(setup.textures))
        {
            const existing = resources.find(parameter => parameter.name === name) ?? null;
            let parameter = CjsSchema.cast(existing, TriTextureParameter);
            if (existing && !parameter) throw new TypeError("Character area texture is not a TriTextureParameter: " + name);
            if (!parameter)
            {
                parameter = new TriTextureParameter();
                parameter.name = name;
                resources.push(parameter);
            }
            parameter.resourcePath = path;
        }
        for (const [ name, value ] of Object.entries(setup.parameters))
        {
            const existing = parameters.find(parameter => parameter.name === name) ?? null;
            let parameter = CjsSchema.cast(existing, Tr2Vector4Parameter);
            if (existing && !parameter) throw new TypeError("Character area parameter is not a Tr2Vector4Parameter: " + name);
            if (!parameter)
            {
                parameter = new Tr2Vector4Parameter();
                parameter.name = name;
                parameters.push(parameter);
            }
            parameter.value.set(value);
        }
        CjsGraph.set(effect, { resources, parameters }, { initialize: false, skipEvents: true });
    }
}
