import { meta, SettingApplies, SettingCategory } from "#schema";
import { TriBatchType } from "#consts/graphics";
import { normalizeResPath } from "#utils/path";
import { BeClasses } from "#exposure/registry";
import { TriTextureParameter } from "../../../trinity/shader/parameter/TriTextureParameter.js";
import { CjsAvatar } from "../CjsAvatar.js";
import { CjsAvatarDollSlot } from "../CjsAvatarDollSlot.js";
import { CjsAvatarSources } from "../compose/CjsAvatarSources.js";
import { CjsAvatarCompositor } from "../compose/CjsAvatarCompositor.js";

/**
 * @typedef {import("../CjsAvatarDoll.js").CjsAvatarDoll} CjsAvatarDoll
 * @typedef {import("../CjsAvatarFactory.js").CjsAvatarBuildPart} CjsAvatarBuildPart
 * @typedef {import("../CjsAvatarFactory.js").CjsAvatarBuildData} CjsAvatarBuildData
 * @typedef {import("../data/CjsAvatarDataBuildStep.js").CjsAvatarDataBuildStep} CjsAvatarDataBuildStep
 * @typedef {import("../data/CjsAvatarDataGeneric.js").CjsAvatarDataGeneric} CjsAvatarDataGeneric
 * @typedef {import("../../../trinity/core/mesh/Tr2Mesh.js").Tr2Mesh} Tr2Mesh
 * @typedef {import("../../../trinity/shader/Tr2Effect.js").Tr2Effect} Tr2Effect
 */


/**
 * What `CjsAvatarBuildLayer.compose` reads of a build's data (`CjsAvatarBuildData` holds it): the generic, the sex's
 * facts (its `headSkinMeshes`) and the archetype's part type name, which names its slot.
 * @typedef {Object} CjsAvatarComposeData
 * @property {CjsAvatarDataGeneric} generic The generic.
 * @property {import("../data/CjsCharacterDataSex.js").CjsCharacterDataSex} sex The sex's facts.
 * @property {string} archetype The archetype's part type name.
 */


/**
 * Build code for parts that only bake: makeup, skin, eyes, decals, tattoos and the garments drawn into the body's
 * maps. Each worn part's bake layers (`CjsAvatarSources.getLayers`) go into its part type's slot in the handed doll,
 * their textures held by path; once every step has run, `compose` hands every slot's layers to the compositor and
 * `bind` binds the composed outputs to the areas that sample them. Which part types use it is data: the build order's
 * step names them. It also holds what every build class that draws meshes shares: joining meshes to the doll
 * (`addModel`), naming their effects as a consumer group (`effectsOf`, `addConsumers`), drawing an area with a
 * replacement effect file and its setup (`swapEffects`) and with the entry the scene inputs need (`pickSceneEntries`).
 *
 * Modelled on: EveSOF (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:524-4326)
 * One `Setup*` section, split into its own class.
 */
@meta.define("CjsAvatarBuildLayer")
export class CjsAvatarBuildLayer
{

    /**
     * Whether an area draws the effect a generic replacement row names in place of the one its `.black` authors, with
     * that effect's setup (`swapEffects`): the effects the client's baked characters draw. On by default. Off, every
     * area draws the effect it authors, for comparing the two; the seams and the lost scattering the rows fix come back.
     * Read each time a build class swaps a part's effects, so a change shows on the parts built after it (all of them
     * once the character is built again), not on what is drawn now. Ours.
     * @type {boolean}
     */
    @meta.setting({
        name: "characterBakedEffects",
        category: SettingCategory.CHARACTERS,
        applies: SettingApplies.CREATE
    })
    static characterBakedEffects = true;

    /**
     * Builds each of the step's part types the rules wear into its slot: the part's bake layers, read with the part
     * (`CjsAvatarFactory._ReadPartSource`), each texture they read held by path.
     * @param {CjsAvatarBuildData} data What the factory read for the build.
     * @param {CjsAvatarDataBuildStep} step The step: its part types.
     * @param {CjsAvatarDoll} doll The doll to write into.
     * @returns {void}
     */
    static setup(data, step, doll)
    {
        for (const name of step.partTypes)
        {
            const read = data.parts.get(name);
            if (read === undefined) continue;

            const slot = new CjsAvatarDollSlot();
            slot.AddLayers(read.layers);
            doll.SetSlot(name, slot);
        }
    }

    /**
     * Updates the step's part types in a built doll, the avatar factory's update having read what changed
     * (`CjsAvatarFactory.UpdateSlots`): each part read again is built again (`setup`), and each whose item stayed takes
     * its new layers in its slot (`updateLayers`).
     * @param {CjsAvatarBuildData} data What the factory read for the update.
     * @param {CjsAvatarDataBuildStep} step The step: its part types.
     * @param {CjsAvatarDoll} doll The doll to update.
     * @returns {void}
     */
    static update(data, step, doll)
    {
        CjsAvatarBuildLayer.setup(data, step, doll);
        CjsAvatarBuildLayer.updateLayers(data, step, doll);
    }

    /**
     * Nothing to do once an update is in (`CjsAvatarDoll.CommitUpdate`): the step's new slots are drawn from then on.
     * @param {CjsAvatarBuildData} data What the factory read for the update.
     * @param {CjsAvatarDataBuildStep} step The step.
     * @param {CjsAvatarDoll} doll The doll.
     * @returns {void}
     */
    static commit(data, step, doll)
    {
    }

    /**
     * The slots the step holds once an update is in, in the order a build joins their meshes: its part types the rules
     * wear, in order. A slot no step names is taken out (`CjsAvatarFactory._TakeOutUnnamed`); an update's meshes join
     * the model in this order (`CjsAvatarDoll.EndUpdate`).
     * @param {CjsAvatarBuildData} data What the factory read: the rules.
     * @param {CjsAvatarDataBuildStep} step The step: its part types.
     * @param {CjsAvatarDoll} doll The doll.
     * @returns {string[]}
     */
    static slotNames(data, step, doll)
    {
        return step.partTypes.filter(name => data.rules.parts.includes(name));
    }

    /**
     * Gives each of the step's part types whose item stayed (the factory's `layered` reads: a colour, palette or weight
     * edit) its new bake layers, in the slot it has, so what the slot built stays (`CjsAvatarDoll.SetSlotLayers`). A
     * part type the doll holds no slot for (a part the build left out for its failure) stays out until it is built
     * again. Shared by every build class whose parts compose layers.
     * @param {CjsAvatarBuildData} data What the factory read for the update: its `layered` reads.
     * @param {CjsAvatarDataBuildStep} step The step: its part types.
     * @param {CjsAvatarDoll} doll The doll to update.
     * @returns {void}
     */
    static updateLayers(data, step, doll)
    {
        for (const name of step.partTypes)
        {
            const read = data.layered.get(name);
            if (read !== undefined && doll.GetUpdateSlot(name) !== null) doll.SetSlotLayers(name, read.layers);
        }
    }

    /**
     * Joins meshes to the doll's model, as every build class that draws meshes does: each effect of their areas
     * (`effectsOf`) takes the maps by path (`CjsAvatarDollSlot.SetEffectTextures`) but those the binding table binds a
     * composed output over for the group (`unboundMaps`), and joins the consumer group, where one is named
     * (`addConsumers`); each mesh is shown or hidden; then the meshes join the doll in the slot
     * (`CjsAvatarDoll.AddMeshes`).
     * @param {CjsAvatarBuildData} data What the factory read for the build: its consumer groups.
     * @param {CjsAvatarDollSlot} slot The slot that holds the meshes and the maps.
     * @param {CjsAvatarDoll} doll The doll.
     * @param {Tr2Mesh[]} meshes The meshes.
     * @param {Object<string, string>} maps Each map's res path, by texture parameter name.
     * @param {string} consumer The consumer group their areas join; "" for none.
     * @param {boolean} display Whether the meshes are shown.
     * @returns {Tr2Effect[]} Their areas' effects (`effectsOf`).
     */
    static addModel(data, slot, doll, meshes, maps, consumer, display)
    {
        const effects = CjsAvatarBuildLayer.effectsOf(meshes), named = CjsAvatarBuildLayer.unboundMaps(data.generic, consumer, maps);
        for (const effect of effects) slot.SetEffectTextures(effect, named);
        if (consumer !== "") CjsAvatarBuildLayer.addConsumers(data, consumer, effects);

        for (const mesh of meshes) mesh.display = display;
        doll.AddMeshes(slot, meshes);
        return effects;
    }

    /**
     * The maps a consumer group's effects take by path: those handed, less each parameter a row of the generic's binding
     * table (`outputBindings`) binds a composed output to for that group (`bind`), so no slot requests or keeps alive a
     * map nothing samples (another foundation's maps, after an archetype edit). All of them for no group (""): an area
     * routed to its group by region afterwards (`addAreaConsumers`) takes them all.
     * @param {CjsAvatarDataGeneric} generic The generic: its `outputBindings`.
     * @param {string} consumer The group's name, or "".
     * @param {Object<string, string>} maps Each map's res path, by texture parameter name.
     * @returns {Object<string, string>} The maps handed, or a new object without the bound ones.
     */
    static unboundMaps(generic, consumer, maps)
    {
        if (consumer === "") return maps;
        const named = {};
        for (const name in maps)
        {
            if (!generic.outputBindings.some(row => row.consumer === consumer && row.parameter === name)) named[name] = maps[name];
        }
        return named;
    }

    /**
     * The effects of meshes' areas, each once, in mesh and batch type order. An area may hold no effect, as Carbon's
     * may (`Tr2MeshArea::GetMaterialInterface`, tested at `Tr2MeshArea.cpp:222`, `Tr2MeshBase.cpp:590`): it gives none.
     * @param {Tr2Mesh[]} meshes The meshes.
     * @returns {Tr2Effect[]}
     */
    static effectsOf(meshes)
    {
        const effects = [];
        for (const mesh of meshes)
        {
            for (const area of mesh.GetAllAreas()) if (area.effect !== null && !effects.includes(area.effect)) effects.push(area.effect);
        }
        return effects;
    }

    /**
     * Points each effect at the file a replacement row names for its path, compared in the catalogue's form: as Carbon
     * normalises a res path (`normalizeResPath`), as the rows are authored. An effect no row names keeps its file. A
     * swapped effect then takes the generic's setup for the file it draws, where `swapEffectSetups` keys one: its textures
     * by path, held by the slot (`CjsAvatarDollSlot.SetEffectTextures`), and its Vector4 parameters, over what the area
     * authors. Shared by every build class that draws an effect in place of the one its area authors (the drape's
     * `meshDependantEffects`, the body's `bodyEffects`, a garment's `garmentEffects`). With `characterBakedEffects` off it
     * swaps nothing.
     * @param {CjsAvatarBuildData} data What the factory read for the build: the generic's `swapEffectSetups`.
     * @param {CjsAvatarDollSlot} slot The slot that holds the effects' meshes and maps.
     * @param {Tr2Effect[]} effects The effects.
     * @param {import("../../../global/data/CjsDataString.js").CjsDataString[]} replacements
     *   Each authored effect path, normalised (`name`), and the path drawn in its place (`value`).
     * @returns {void}
     */
    static swapEffects(data, slot, effects, replacements)
    {
        if (!CjsAvatarBuildLayer.characterBakedEffects) return;

        for (const effect of effects)
        {
            const path = normalizeResPath(effect.effectFilePath), replacement = replacements.find(entry => entry.name === path);
            if (replacement === undefined) continue;
            effect.SetEffectPathName(replacement.value);

            const setup = data.generic.swapEffectSetups.find(entry => entry.effect === replacement.value);
            if (setup === undefined) continue;
            const textures = {};
            for (const texture of setup.textures) textures[texture.name] = texture.resFilePath;
            slot.SetEffectTextures(effect, textures);
            for (const parameter of setup.parameters) effect.SetParameter__Vector4(parameter.name, parameter.value);
        }
    }

    /**
     * Points each area of meshes whose effect a V5 row keys, by the path it draws after any swap (`swapEffects`) and
     * compared in the catalogue's form (`normalizeResPath`), at that row's entry, or at its transparent entry where the
     * area is in its mesh's transparent list, when the build draws for V5 scene inputs (`CjsAvatarBuildData.sceneInputs`,
     * `CjsAvatarDataGeneric.v5Effects`). For the interior scene's inputs it changes nothing: the areas draw the shipped
     * effects. Called where each build class swaps, once the meshes' areas are in the lists they are drawn in; a change
     * of inputs builds the steps that read them again (`CjsAvatarFactory.UpdateSlots`).
     *
     * Ours (the V5 character entries).
     * @param {CjsAvatarBuildData} data What the factory read for the build: its scene inputs and the generic's rows.
     * @param {Tr2Mesh[]} meshes The meshes.
     * @returns {void}
     */
    static pickSceneEntries(data, meshes)
    {
        if (data.sceneInputs !== CjsAvatar.SceneInputs.SCENE_INPUTS_V5) return;

        const rows = data.generic.v5Effects;
        for (const mesh of meshes)
        {
            const transparent = mesh.GetAreas(TriBatchType.TRIBATCHTYPE_TRANSPARENT);
            for (const area of mesh.GetAllAreas())
            {
                if (area.effect === null) continue;

                const file = normalizeResPath(area.effect.effectFilePath), row = rows.find(entry => entry.effect === file);
                if (row !== undefined) area.effect.SetEffectPathName(transparent.includes(area) ? row.transparentEntry : row.entry);
            }
        }
    }

    /**
     * Moves each built area whose `drawBatchType` is not the batch type it authors into that batch type's list of its
     * mesh, through the mesh's area lists (`Tr2MeshBase.RemoveArea`, `AddArea`), appended in the model's order.
     *
     * Ours: the client's baked characters draw a hair style's areas in other batches than its
     * `.black` authors (`res:/graphics/character/unique/characterselect/<name>/unique.black`); the catalogue gives
     * each area's batch from its part type's `areaBatches` rows (`CjsAvatarDataMgr.GetAreaBatchData`).
     * @param {object[]} areas The built areas, each with its catalogue record and the batch type it is drawn in
     *   (`CjsAvatarFactory._CreateModel`).
     * @param {Tr2Mesh} areas[].mesh The area's mesh.
     * @param {import("../../../trinity/core/mesh/Tr2MeshArea.js").Tr2MeshArea} areas[].area The area.
     * @param {{ batchType: number }} areas[].record Its catalogue record: the batch type it authors.
     * @param {number} areas[].drawBatchType The batch type it is drawn in.
     * @returns {void}
     */
    static drawAreas(areas)
    {
        for (const { mesh, area, record, drawBatchType } of areas)
        {
            if (drawBatchType === record.batchType) continue;
            mesh.RemoveArea(record.batchType, area);
            mesh.AddArea(drawBatchType, area);
        }
    }

    /**
     * Routes built areas into consumer groups by a part type's `areaConsumers`: each area's effect joins the group of the
     * first row whose region is the area's atlas region (the catalogue's record of it) and whose batch type, where it
     * names one, is the batch type the area is drawn in (`drawBatchType`, `drawAreas`); an area no row matches is not
     * drawn.
     *
     * Ours: its region lists and batch split are data.
     * @param {CjsAvatarBuildData} data What the factory read for the build: its `consumers`.
     * @param {import("../data/CjsAvatarDataAreaConsumer.js").CjsAvatarDataAreaConsumer[]} rows The part type's rows.
     * @param {object[]} areas The built areas, each with its catalogue record and the batch type it is drawn in
     *   (`CjsAvatarFactory._CreateModel`).
     * @param {import("../../../trinity/core/mesh/Tr2MeshArea.js").Tr2MeshArea} areas[].area The area.
     * @param {{ region: string }} areas[].record Its catalogue record: its atlas region.
     * @param {number} areas[].drawBatchType The batch type it is drawn in.
     * @returns {void}
     */
    static addAreaConsumers(data, rows, areas)
    {
        for (const { area, record, drawBatchType } of areas)
        {
            const row = rows.find(value => value.region === record.region && (value.batchType === "" || TriBatchType[value.batchType] === drawBatchType));
            if (row === undefined) area.display = false;
            else if (area.effect !== null) CjsAvatarBuildLayer.addConsumers(data, row.consumer, [ area.effect ]);
        }
    }

    /**
     * Names a group of built areas' effects as a consumer of the binding table, for `bind`.
     * @param {CjsAvatarBuildData} data What the factory read for the build: its `consumers`.
     * @param {string} consumer The group's name.
     * @param {Tr2Effect[]} effects The effects.
     * @returns {void}
     */
    static addConsumers(data, consumer, effects)
    {
        if (!data.consumers.has(consumer)) data.consumers.set(consumer, []);
        for (const effect of effects) data.consumers.get(consumer).push(effect);

        // Ours: on the V5 entries, the group's environment reflection response (the generic's `spaceReflections`).
        if (data.sceneInputs !== CjsAvatar.SceneInputs.SCENE_INPUTS_V5) return;
        const row = data.generic.spaceReflections.find(entry => entry.name === consumer);
        if (row === undefined) return;
        for (const effect of effects) effect.SetParameter__Vector4("MaterialSpaceReflection", row.value);
    }

    /**
     * Hands the doll's bake layers to the compositor (`CjsAvatarCompositor.compose`): the archetype slot's base layers
     * first, then each slot's in the generic's `bakeOrder`, then the layers of each output whose base is a part type
     * (`CjsAvatarSources.getPartBaseLayers`, the brow), then the neutral layer of each sampled output marked `neutral`
     * that no layer draws into (`CjsAvatarSources.getNeutralLayers`: a hair or accessory map its part has none for);
     * these last two go into a slot named by their output (output names are not part type names), so the doll holds
     * every layer it composes in a slot; a tattoo bake draws the sex's `headSkinMeshes`. An output's slot the doll
     * already holds takes the new layers (`SetSlotLayers`); one whose output has none now is taken out. The compositor
     * composes the outputs an area of the doll samples (each output a binding row names for a consumer group the doll
     * holds an effect of, `CjsAvatarDoll.consumers`), and of those only the ones whose layers changed.
     *
     * Ours: the composition order (bases, then parts by rank) is read from the slots.
     * @param {CjsAvatarComposeData} data What the factory read for the build or a value edit: the generic, the sex and
     *   the archetype's name.
     * @param {CjsAvatarDoll} doll The doll, its slots built and its consumer groups added.
     * @returns {void}
     */
    static compose(data, doll)
    {
        const sampled = new Set();
        for (const row of data.generic.outputBindings)
        {
            const group = doll.consumers.get(row.consumer);
            if (group !== undefined && group.length > 0) sampled.add(row.output);
        }

        const bases = doll.GetUpdateSlot(data.archetype), layers = bases === null ? [] : Array.from(bases.layers), parts = [];
        for (const name of data.generic.bakeOrder)
        {
            const slot = doll.GetUpdateSlot(name);
            if (slot === null) continue;
            for (const layer of slot.layers) layers.push(layer);
            parts.push({ name, layers: slot.layers });
        }
        // The part bases, then the neutral layers: each joins the layers and its output's slot layers.
        const following = new Map(), { targetOrder, neutralLayers, neutralOperation } = data.generic;
        const follow = layer =>
        {
            layers.push(layer);
            if (!following.has(layer.output)) following.set(layer.output, []);
            following.get(layer.output).push(layer);
        };
        for (const layer of CjsAvatarSources.getPartBaseLayers(targetOrder, parts)) follow(layer);
        for (const layer of CjsAvatarSources.getNeutralLayers(targetOrder, neutralLayers, neutralOperation, layers, sampled)) follow(layer);
        for (const target of data.generic.targetOrder)
        {
            for (const { name } of target.outputs) if (!following.has(name) && doll.GetUpdateSlot(name) !== null) doll.RemoveSlot(name);
        }
        for (const [ name, drawn ] of following)
        {
            if (doll.GetUpdateSlot(name) !== null) doll.SetSlotLayers(name, drawn);
            else
            {
                const slot = new CjsAvatarDollSlot();
                slot.AddLayers(drawn);
                doll.SetSlot(name, slot);
            }
        }

        CjsAvatarCompositor.compose(doll, data.generic, layers, data.sex.headSkinMeshes.map(entry => entry.str), sampled);
    }

    /**
     * The slots `compose` holds by output name (the part bases' and the neutral layers'), which it puts in and takes out
     * itself: each output of the generic's `targetOrder`, so no other rule takes them out
     * (`CjsAvatarFactory._TakeOutUnnamed`).
     * @param {CjsAvatarBuildData} data What the factory read: the generic.
     * @returns {string[]}
     */
    static composedSlotNames(data)
    {
        const names = [];
        for (const target of data.generic.targetOrder) for (const { name } of target.outputs) names.push(name);
        return names;
    }

    /**
     * Binds the composed outputs to the built areas that sample them, by the generic's binding table
     * (`outputBindings`): each row's output to its parameter on every effect of its consumer group
     * (`TriTextureParameter::SetResource`, `TriTextureParameter.cpp:247-269`), the texture parameter added where the
     * effect authors none (`Tr2Effect::SetResourceTexture2D`, `Tr2Effect.cpp:2287-2298`). Then every other texture a
     * consumer samples through one of the generic's `materialMaps` is handed to the doll to be sampled as full colour
     * (`CjsAvatarDoll.SetMaterialExpansion`). The outputs and the full-colour copies are kept across compositions, so
     * each area binds once: an update binds only the areas it built, its consumer groups holding only theirs.
     *
     * Ours: the consumer lists and the compact specular expansion over the body's and head's areas are data.
     * @adapted the outputs bind when the doll is built, before they are first composed, so an area samples its output's
     *   cleared target until the output composes.
     * @param {CjsAvatarBuildData} data What the factory read for the build: its consumer groups.
     * @param {CjsAvatarDoll} doll The doll, composed.
     * @returns {void}
     */
    static bind(data, doll)
    {
        const { generic } = data, bound = new Set();
        for (const row of generic.outputBindings)
        {
            const effects = data.consumers.get(row.consumer);
            if (effects === undefined) continue;
            const texture = doll.GetTarget(row.output);
            for (const effect of effects)
            {
                // An area that authors no slot of the name gets one, as Carbon's SetResourceTexture2D adds the texture
                // parameter an effect lacks (Tr2Effect.cpp:2287-2298); a resource of the name that is no texture stays.
                if (effect.GetResourceByName(row.parameter) === null) effect.SetResourceTexture2D(row.parameter);
                const parameter = BeClasses.DynamicCast(effect.GetResourceByName(row.parameter), TriTextureParameter);
                if (parameter === null) continue;
                parameter.SetResource(texture);
                bound.add(parameter);
            }
        }

        for (const effects of data.consumers.values())
        {
            for (const effect of effects)
            {
                for (const name of generic.materialMaps)
                {
                    const parameter = BeClasses.DynamicCast(effect.GetResourceByName(name), TriTextureParameter);
                    if (parameter !== null && !bound.has(parameter) && parameter.resourcePath !== "") doll.SetMaterialExpansion(parameter.resourcePath, parameter, generic);
                }
            }
        }
    }

}
