import { meta } from "#schema";
import * as CcpLog from "../../../global/logging/ccpLog.js";
import { vec4 } from "#math/vec4";
import { CjsAvatarDollSlot } from "../CjsAvatarDollSlot.js";
import { CjsAvatarSources } from "../compose/CjsAvatarSources.js";

/**
 * @typedef {import("../CjsAvatarDoll.js").CjsAvatarDoll} CjsAvatarDoll
 * @typedef {import("../CjsAvatarFactory.js").CjsAvatarBuildData} CjsAvatarBuildData
 * @typedef {import("../CjsAvatarFactory.js").CjsAvatarBuildModel} CjsAvatarBuildModel
 * @typedef {import("../data/CjsAvatarDataBuildStep.js").CjsAvatarDataBuildStep} CjsAvatarDataBuildStep
 * @typedef {import("../data/CjsAvatarDataGeneric.js").CjsAvatarDataGeneric} CjsAvatarDataGeneric
 * @typedef {import("../../../trinity/core/mesh/Tr2Mesh.js").Tr2Mesh} Tr2Mesh
 * @typedef {import("../../../trinity/shader/Tr2Effect.js").Tr2Effect} Tr2Effect
 */


/**
 * Build code for the body the other parts sit on: the foundation's model on its skeleton, every body carrier (shown or
 * hidden by `display`, so a garment's change flips a flag, `update`), the
 * generic head with its eye-wet borrow and its lashes, and the foundation's brow carrier, all joined into the doll's
 * model, and the foundation's base layers and the lashes' layer. It builds its own kind only, writing into the
 * archetype's slot in the handed doll (the brow carrier's maps into a slot of their own), with resources held by path,
 * and names each group of areas it builds as a
 * consumer of the binding table (`consumers`). Which part type uses it is data: the build order's step names it.
 *
 * Moved from today's foundation, carrier, head and brow preparation (`CjsPaperDollInstance.js:449-563, 644-673,
 * 797-804, 1552-1600`; Graphene `TrinityCharacter.js:1438-1505`, `bodyCarriers.js`), its waits gone: every map is named
 * by path, and resMan loads it.
 *
 * Modelled on: EveSOF::SetupMesh (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:698-737)
 * One `Setup*` section, split into its own class (extensions register).
 */
@meta.define("CjsAvatarBuildBody")
export class CjsAvatarBuildBody
{

    /** Reused while the body is built. */
    static scratch = { vec4_0: vec4.create() };

    /**
     * The consumer groups (`CjsAvatarDataBinding.consumer`) the body's areas join: the body carriers', the head's
     * by the sex's mesh lists it is chosen by (skin, eyes, lashes), the head's other meshes', and the brow carrier's.
     * Code vocabulary: the names the binding table's rows use for the groups this class builds.
     */
    static consumers = {
        carriers: "bodyCarriers", skin: "headSkinMeshes", eyes: "headEyeMeshes", lashes: "headLashMeshes", head: "headMeshes",
        brow: "browCarrier"
    };

    /**
     * Builds the body into the doll: the foundation body's model becomes the doll's, on the foundation's skeleton; then
     * the carriers' (`setupCarrier`), the generic head's (`setupHead`) and the brow carrier's (`setupBrow`) meshes join
     * it; then the foundation's base layers (`CjsAvatarSources.getLayers` for the archetype) over its maps, the eye
     * meshes' own as the generic's `eyeRegion`, and the lashes' layer (`setupLashes`). A model that did not load is
     * logged and left out.
     * @param {CjsAvatarBuildData} data What the factory read for the build.
     * @param {CjsAvatarDataBuildStep} step The body's step.
     * @param {CjsAvatarDoll} doll The doll to write into.
     * @returns {void}
     */
    static setup(data, step, doll)
    {
        const { body, foundation, generic } = data;
        if (body.model === null)
        {
            CcpLog.CCP_LOGERR("Avatar build: the body model %s did not load; the character is not drawn", body.path);
            return;
        }

        const slot = new CjsAvatarDollSlot();
        doll.model = body.model;
        slot.SetGeometry(body.skeleton);

        for (const { carrier, path, model } of body.carriers) CjsAvatarBuildBody.setupCarrier(data, carrier, path, model, slot, doll);
        const eyes = CjsAvatarBuildBody.setupHead(data, slot, doll);
        CjsAvatarBuildBody.setupBrow(data, slot, doll);

        const read = data.parts.get(data.archetype);
        const maps = { ...foundation.bindings, [generic.eyeRegion]: eyes };
        slot.AddLayers(CjsAvatarSources.getLayers(read.part, read.partType, { ...read.source, foundation: maps }));
        CjsAvatarBuildBody.setupLashes(data, slot);
        doll.SetSlot(data.archetype, slot);
    }

    /**
     * Updates the body in a built doll in place, the avatar factory's update having read what changed
     * (`CjsAvatarFactory.UpdateSlots`): each body carrier whose shown state changed is shown or hidden (`showCarrier`),
     * its meshes staying joined; and the brow carrier, where it was read again, takes its maps again from the worn carrier
     * part when that part was built again (`setupBrowMaps`, which replaces the maps' slot, so the earlier maps' links
     * go), and is shown while a worn part type is the carrier's. The body's model, head and layers stay as built: a new
     * foundation is a new doll.
     *
     * Ours: a garment that shows or hides a carrier changes a flag, not the slot (layer 10 decision 5), as the brow
     * carrier's `display` already did.
     * @param {CjsAvatarBuildData} data What the factory read for the update: the carriers whose state changed, with
     *   their meshes in the doll.
     * @param {CjsAvatarDataBuildStep} step The body's step.
     * @param {CjsAvatarDoll} doll The doll to update.
     * @returns {void}
     */
    static update(data, step, doll)
    {
        const { body, generic } = data;
        for (const { carrier, model } of body.carriers) if (model !== null) CjsAvatarBuildBody.showCarrier(carrier, model.meshes, generic);

        const brow = body.brow;
        if (brow.model === null) return;
        if (Array.from(data.parts.values()).some(read => read.partType.carrier)) CjsAvatarBuildBody.setupBrowMaps(data, CjsAvatarBuildBody.effectsOf(brow.model.meshes), doll);
        for (const mesh of brow.model.meshes) mesh.display = brow.shown;
    }

    /**
     * Shows or hides one body carrier's meshes: a hidden carrier's are all hidden; a shown one's draw, except a nude
     * carrier's cut-mask shells (`carrierShells`), which draw only where the generic's `shellsDraw` says.
     * @param {import("../CjsAvatarRules.js").CjsAvatarCarrier} carrier The carrier, as the rules show it.
     * @param {Tr2Mesh[]} meshes Its meshes.
     * @param {CjsAvatarDataGeneric} generic The generic.
     * @returns {void}
     */
    static showCarrier(carrier, meshes, generic)
    {
        const shells = carrier.garment ? [] : CjsAvatarBuildBody.carrierShells(meshes, generic);
        for (const mesh of meshes) mesh.display = carrier.shown && (generic.shellsDraw || !shells.includes(mesh));
    }

    /**
     * The lashes' layer: the sex's eyelash detail colourised through its zone map in the eyelash colours, the first
     * layer of the generic's `eyelashOutput`, drawn with its `baseOperation` (`CjsAvatarSources.getOutputLayer`). The
     * lash meshes take that output and the eyelash specular map (`setupHead`).
     *
     * Moved from `CjsPaperDollHeadComposer.composeLashes` (`CjsPaperDollHeadComposer.js:126-140`).
     * @param {CjsAvatarBuildData} data What the factory read for the build.
     * @param {CjsAvatarDollSlot} slot The archetype's slot.
     * @returns {void}
     */
    static setupLashes(data, slot)
    {
        const { maps, colors } = data.lashes;
        slot.AddLayers([ CjsAvatarSources.getOutputLayer(data.generic.targetOrder, data.generic.eyelashOutput, { texture: maps.detail, zone: maps.zones }, colors) ]);
    }

    /**
     * Names a group of built areas' effects as a consumer of the binding table, for `CjsAvatarBuildLayer.bind`.
     * @param {CjsAvatarBuildData} data What the factory read for the build: its `consumers`.
     * @param {string} consumer The group's name.
     * @param {Tr2Effect[]} effects The effects.
     * @returns {void}
     */
    static addConsumers(data, consumer, effects)
    {
        if (!data.consumers.has(consumer)) data.consumers.set(consumer, []);
        for (const effect of effects) data.consumers.get(consumer).push(effect);
    }

    /**
     * Joins one body carrier's meshes to the doll, shown or not (`showCarrier`): every carrier is built, so a garment
     * that shows or hides one changes its meshes' `display` (`update`); every carrier's backing areas lose their cutout weight (`clearBackingCutout`);
     * every area takes the foundation's body maps and the generic's `bodyMaps` over them, and joins the body carriers'
     * consumer group (`consumers`); and a nude carrier's areas the
     * composed cut mask clips take the generic's `cutMaskClipValue` (`cutMaskClipEffects`), the clip today's Graphene
     * switch turned on (`TrinityCharacter.js:601-626`).
     *
     * Moved from `CjsPaperDollInstance.PrepareBodyCarrierAssembly` (`CjsPaperDollInstance.js:485-507`) and Graphene's
     * body bindings (`TrinityCharacter.js:1443-1454`).
     * @adapted a garment's body piece that replaces a nude carrier whole, and a nude carrier's mesh a shown garment carries
     *   its own copy of, are compared by vertex positions (`CjsPaperDollInstance.js:729-738, 769-784`), which the
     *   synchronous build cannot read; both draw here.
     * @param {CjsAvatarBuildData} data What the factory read for the build.
     * @param {import("../CjsAvatarRules.js").CjsAvatarCarrier} carrier The carrier.
     * @param {string} path Its model's path, or "" for none.
     * @param {?CjsAvatarBuildModel} model Its meshes, or null when its model did not load.
     * @param {CjsAvatarDollSlot} slot The archetype's slot.
     * @param {CjsAvatarDoll} doll The doll.
     * @returns {void}
     */
    static setupCarrier(data, carrier, path, model, slot, doll)
    {
        if (model === null)
        {
            CcpLog.CCP_LOGERR("Avatar build: body carrier %s's model '%s' did not load; not drawn", carrier.path, path);
            return;
        }
        const generic = data.generic;

        CjsAvatarBuildBody.showCarrier(carrier, model.meshes, generic);
        CjsAvatarBuildBody.clearBackingCutout(model.meshes, generic);

        const maps = { ...data.foundation.bindings.body };
        for (const entry of generic.bodyMaps) maps[entry.name] = entry.value;
        const effects = CjsAvatarBuildBody.effectsOf(model.meshes);
        for (const effect of effects) slot.SetEffectTextures(effect, maps);
        if (!carrier.garment)
        {
            for (const effect of CjsAvatarBuildBody.cutMaskClipEffects(effects, generic)) effect.SetParameter__Vector4(generic.cutMaskClipParameter, generic.cutMaskClipValue);
        }
        CjsAvatarBuildBody.addConsumers(data, CjsAvatarBuildBody.consumers.carriers, effects);
        doll.AddMeshes(slot, model.meshes);
    }

    /**
     * Joins the generic head's meshes to the doll: its eye-wet area takes the borrowed effect, and every other area its
     * maps: a skin mesh (the sex's `headSkinMeshes`) the foundation's head maps and the support maps a fitted part takes;
     * any other the generic head's support maps of the generic's `headSupportMaps` channels, and then an eye mesh (the
     * sex's `headEyeMeshes`) the generic's `eyeMaps`, any other the support maps, a lash mesh (the sex's
     * `headLashMeshes`) with the eyelash specular map over them. Each mesh's areas join their consumer group
     * (`consumers`): skin, eyes, lashes, or the head's others.
     *
     * Moved from Graphene's head build (`TrinityCharacter.js:1459-1505`) and `CjsPaperDollInstance.ResolveHeadMeshes`
     * and `PrepareEyeWetMaterial` (`CjsPaperDollInstance.js:553-583`).
     * @param {CjsAvatarBuildData} data What the factory read for the build.
     * @param {CjsAvatarDollSlot} slot The archetype's slot.
     * @param {CjsAvatarDoll} doll The doll.
     * @returns {Object<string, string>} The eye meshes' own maps by channel, for each channel of the generic's
     *   `eyeRegion` outputs: the base of the composed eyes. Empty when the head did not load.
     * @throws {Error} For a head without exactly one mesh of each of the sex's skin and eye mesh names.
     */
    static setupHead(data, slot, doll)
    {
        const { body, generic, sex, foundation } = data, model = body.head.model;
        if (model === null)
        {
            CcpLog.CCP_LOGERR("Avatar build: the generic head %s did not load; not drawn", body.head.path);
            return {};
        }

        const named = names => names.map(({ str: name }) =>
        {
            const found = model.meshes.filter(mesh => mesh.name === name);
            if (found.length !== 1) throw new Error("Expected one head mesh named " + name + ", found " + found.length);
            return found[0];
        });
        const skin = named(sex.headSkinMeshes), eyes = named(sex.headEyeMeshes), lashes = named(sex.headLashMeshes);

        // The eye-wet area draws the reference's effect, and takes nothing else.
        let wet = null;
        if (body.eyeWet === null) CcpLog.CCP_LOGERR("Avatar build: the eye-wet reference %s did not load; the eye-wet area keeps its own effect", sex.eyeWetReference);
        else
        {
            const borrow = body.eyeWet.borrow.head;
            wet = model.meshes.find(mesh => mesh.name === borrow.mesh);
            wet.GetAreas(borrow.batchType)[borrow.area].effect = body.eyeWet.effect;
        }

        const support = data.supportMaps, head = { ...foundation.bindings.head, ...support }, other = {};
        for (const channel of generic.headSupportMaps) other[channel] = foundation.supportBindings[channel];
        const eye = { ...other }, rest = { ...other, ...support }, lash = { ...rest, SpecularMap: data.lashes.maps.specular };
        for (const entry of generic.eyeMaps) eye[entry.name] = entry.value;

        const { consumers } = CjsAvatarBuildBody;
        for (const mesh of model.meshes)
        {
            mesh.display = true;
            if (mesh === wet) continue;
            const [ maps, consumer ] = skin.includes(mesh) ? [ head, consumers.skin ] : eyes.includes(mesh) ? [ eye, consumers.eyes ]
                : lashes.includes(mesh) ? [ lash, consumers.lashes ] : [ rest, consumers.head ];
            const effects = CjsAvatarBuildBody.effectsOf([ mesh ]);
            for (const effect of effects) slot.SetEffectTextures(effect, maps);
            CjsAvatarBuildBody.addConsumers(data, consumer, effects);
        }
        doll.AddMeshes(slot, model.meshes);

        // The eyes compose over their own maps (`CjsPaperDollEyesComposer.js:83-96`).
        const own = {}, effect = CjsAvatarBuildBody.effectsOf(eyes)[0];
        for (const target of generic.targetOrder)
        {
            for (const output of target.outputs) if (output.region === generic.eyeRegion) own[output.channel] = effect.GetResourceByName(output.channel).resourcePath;
        }
        return own;
    }

    /**
     * Joins the foundation's brow carrier's meshes to the doll, shown while a worn part type is the carrier's
     * (`carrier`, the eyebrows): every area takes the brow carrier's support maps, then the worn carrier part's own maps
     * of the generic's `browMaps` channels (`setupBrowMaps`), and joins the brow carrier's consumer group, whose diffuse
     * is the composed brow output. Its meshes join the archetype's slot.
     *
     * Moved from `CjsPaperDollInstance.CreateBrowAttachment` (`CjsPaperDollInstance.js:1496, 1552-1600`) and the
     * eyebrows' carrier material (`CjsPaperDollColorizedSource.js:253-259`, bound by Graphene's `headComposition.js:33`).
     * @param {CjsAvatarBuildData} data What the factory read for the build.
     * @param {CjsAvatarDollSlot} slot The archetype's slot.
     * @param {CjsAvatarDoll} doll The doll.
     * @returns {void}
     */
    static setupBrow(data, slot, doll)
    {
        const brow = data.body.brow;
        if (brow.model === null)
        {
            CcpLog.CCP_LOGERR("Avatar build: the brow carrier %s did not load; not drawn", brow.path);
            return;
        }
        const effects = CjsAvatarBuildBody.effectsOf(brow.model.meshes);
        CjsAvatarBuildBody.setupBrowMaps(data, effects, doll);
        CjsAvatarBuildBody.addConsumers(data, CjsAvatarBuildBody.consumers.brow, effects);
        for (const mesh of brow.model.meshes) mesh.display = brow.shown;
        doll.AddMeshes(slot, brow.model.meshes);
    }

    /**
     * Names the brow carrier's maps (`browMaps`) on its effects, held in a slot of their own named by the brow carrier's
     * path, which builds nothing: setting it again for another eyebrow item replaces it, so the doll drops its links to
     * the maps no effect samples any more (`CjsAvatarDoll.SetSlot`).
     * @param {CjsAvatarBuildData} data What the factory read: the brow carrier and the parts.
     * @param {Tr2Effect[]} effects The brow carrier's effects.
     * @param {CjsAvatarDoll} doll The doll.
     * @returns {void}
     */
    static setupBrowMaps(data, effects, doll)
    {
        const slot = new CjsAvatarDollSlot(), maps = CjsAvatarBuildBody.browMaps(data);
        for (const effect of effects) slot.SetEffectTextures(effect, maps);
        doll.SetSlot(data.body.brow.path, slot);
    }

    /**
     * The brow carrier's maps: its support maps, then the worn carrier part's own maps of the generic's `browMaps`
     * channels.
     * @param {CjsAvatarBuildData} data What the factory read: the brow carrier and the parts.
     * @returns {Object<string, string>} Each map's path, by parameter name.
     */
    static browMaps(data)
    {
        const maps = { ...data.body.brow.supportBindings };
        for (const read of data.parts.values())
        {
            if (!read.partType.carrier || read.source.maps === null) continue;
            for (const role of read.source.maps.roles) if (data.generic.browMaps.includes(role.property)) maps[role.property] = role.path;
        }
        return maps;
    }

    /**
     * The effects of meshes' areas, each once, in mesh and batch type order; an area without one has none.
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
     * A nude carrier's cut-mask shells, by the generic's cut clip rule: the meshes whose every area is transparent with
     * the rule's influence parameter (`cutMaskClipInfluence`) above its threshold (`cutMaskClipAbove`).
     *
     * Moved from `CjsPaperDollInstance.carrierShells` (`CjsPaperDollInstance.js:644-652`).
     * @param {Tr2Mesh[]} meshes The carrier's meshes.
     * @param {CjsAvatarDataGeneric} generic The generic.
     * @returns {Tr2Mesh[]}
     */
    static carrierShells(meshes, generic)
    {
        return meshes.filter(mesh => mesh.opaqueAreas.length === 0 && mesh.decalAreas.length === 0 && mesh.transparentAreas.length > 0
            && mesh.transparentAreas.every(area =>
            {
                const influence = area.effect.FindParameterByName(generic.cutMaskClipInfluence);
                return influence !== null && influence.GetValue() > generic.cutMaskClipAbove;
            }));
    }

    /**
     * Sets the backing areas' cutout weight by the generic's rule: each opaque and decal area whose cutout colour
     * parameter (`backingCutoutParameter`) has a weight above `backingCutoutAlpha` keeps its colour with that weight.
     *
     * Moved from `CjsPaperDollInstance.clearBackingCutout` (`CjsPaperDollInstance.js:664-673`).
     * @param {Tr2Mesh[]} meshes A carrier's meshes.
     * @param {CjsAvatarDataGeneric} generic The generic.
     * @returns {void}
     */
    static clearBackingCutout(meshes, generic)
    {
        const { vec4_0 } = CjsAvatarBuildBody.scratch;
        for (const mesh of meshes)
        {
            for (const area of [ ...mesh.opaqueAreas, ...mesh.decalAreas ])
            {
                const cutout = area.effect.FindParameterByName(generic.backingCutoutParameter);
                if (cutout === null || cutout.value[3] <= generic.backingCutoutAlpha) continue;
                cutout.SetValue(vec4.set(vec4_0, cutout.value[0], cutout.value[1], cutout.value[2], generic.backingCutoutAlpha));
            }
        }
    }

    /**
     * The nude carrier effects the composed cut mask clips, by the generic's rule: those holding its mask resource
     * (`cutMaskClipResource`) whose influence parameter is above its threshold.
     *
     * Moved from `CjsPaperDollInstance.cutMaskClipEffects` (`CjsPaperDollInstance.js:797-804`).
     * @param {Tr2Effect[]} effects A nude carrier's effects.
     * @param {CjsAvatarDataGeneric} generic The generic.
     * @returns {Tr2Effect[]}
     */
    static cutMaskClipEffects(effects, generic)
    {
        return effects.filter(effect =>
        {
            const influence = effect.FindParameterByName(generic.cutMaskClipInfluence);
            return effect.GetResourceByName(generic.cutMaskClipResource) !== null && influence !== null && influence.GetValue() > generic.cutMaskClipAbove;
        });
    }

}
