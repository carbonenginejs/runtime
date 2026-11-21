import { meta } from "#schema";
import * as CcpLog from "../../../global/logging/ccpLog.js";
import { vec4 } from "#math/vec4";
import { CjsAvatarDollSlot } from "../CjsAvatarDollSlot.js";
import { CjsAvatarSources } from "../compose/CjsAvatarSources.js";
import { CjsAvatarBuildLayer } from "./CjsAvatarBuildLayer.js";

/**
 * @typedef {import("../CjsAvatarDoll.js").CjsAvatarDoll} CjsAvatarDoll
 * @typedef {import("../CjsAvatarFactory.js").CjsAvatarBuildData} CjsAvatarBuildData
 * @typedef {import("../CjsAvatarFactory.js").CjsAvatarBuildModel} CjsAvatarBuildModel
 * @typedef {import("../data/CjsAvatarDataBuildStep.js").CjsAvatarDataBuildStep} CjsAvatarDataBuildStep
 * @typedef {import("../data/CjsAvatarDataGeneric.js").CjsAvatarDataGeneric} CjsAvatarDataGeneric
 * @typedef {import("../compose/CjsAvatarSources.js").CjsAvatarLayer} CjsAvatarLayer
 * @typedef {import("../../../trinity/core/mesh/Tr2Mesh.js").Tr2Mesh} Tr2Mesh
 * @typedef {import("../../../trinity/shader/Tr2Effect.js").Tr2Effect} Tr2Effect
 */


/**
 * Build code for the body the other parts sit on: the foundation's model on its skeleton, every body carrier (shown or
 * hidden by `display`), the generic head with its eye-wet borrow and its lashes, and the foundation's brow carrier, all
 * joined into the doll's model, and the foundation's base layers and the lashes' layer. It builds its own kind only,
 * writing into the handed doll by slot: the archetype's slot holds the skeleton and the base layers, and each body
 * carrier, the generic head and the brow carrier (its meshes and its maps) has a slot of its own named by its model's
 * path, so an edit builds again only the one that changed (`update`). Resources are held by path, and each group of
 * areas it builds is named as a consumer of the binding table (`consumers`). Which part type uses it is data: the build
 * order's step names it, and what else its head and brow carrier are built from is the step's `reads` (`roles`).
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
     * The slot roles a build step row's `reads` name (`CjsAvatarDataBuildStep.reads`) for this class's slots besides
     * the archetype's: the generic head's and the brow carrier's. Code vocabulary: the names the shipped rows use.
     */
    static roles = { head: "head", brow: "brow" };

    /**
     * Builds the body into the doll: the foundation body's model becomes the doll's, on the foundation's skeleton; then
     * each carrier's (`setupCarrier`), the generic head's (`setupHead`) and the brow carrier's (`setupBrow`) meshes join
     * it, each in its own slot; then the archetype's slot takes the skeleton, the foundation's base layers and the
     * lashes' layer (`baseLayers`). A model that did not load is logged and left out.
     * @param {CjsAvatarBuildData} data What the factory read for the build.
     * @param {CjsAvatarDataBuildStep} step The body's step.
     * @param {CjsAvatarDoll} doll The doll to write into.
     * @returns {void}
     */
    static setup(data, step, doll)
    {
        const { body } = data;
        if (body.model === null)
        {
            CcpLog.CCP_LOGERR("Avatar build: the body model %s did not load; the character is not drawn", body.path);
            return;
        }

        doll.model = body.model;
        for (const { carrier, path, model } of body.carriers) CjsAvatarBuildBody.setupCarrier(data, carrier, path, model, doll);
        const head = CjsAvatarBuildBody.setupHead(data, doll);
        CjsAvatarBuildBody.setupBrow(data, doll);

        const slot = new CjsAvatarDollSlot();
        slot.SetGeometry(body.skeleton);
        slot.AddLayers(CjsAvatarBuildBody.baseLayers(data, head));
        doll.SetSlot(data.archetype, slot);
    }

    /**
     * Updates the body in a built doll, the avatar factory's update having read what changed
     * (`CjsAvatarFactory.UpdateSlots`): each body carrier read again (its rule entry changed: shown, hidden, another
     * model) is built again in a new slot (`setupCarrier`), and so are the generic head and the brow carrier where the
     * factory read them again (their `reads` changed: the beard, whose fur sits on the head's areas; the eyebrows, whose
     * maps the brow carrier takes); each new slot replaces the drawn one when the update is put in
     * (`CjsAvatarDoll.CommitUpdate`). The archetype's slot keeps its skeleton and takes its base layers again
     * (`baseLayers`), over the foundation's maps the update read, in place: the compositor composes only the outputs whose
     * layers changed. The body's model stays: another sex is a new avatar.
     *
     * Ours: today's in-place update (`CjsPaperDollInstance.Update`) by slot; a carrier's change is a new slot, not a flag
     * on a drawn mesh.
     * @param {CjsAvatarBuildData} data What the factory read for the update: each carrier, the head and the brow carrier,
     *   with whether to build it (`build`) and, then, its model.
     * @param {CjsAvatarDataBuildStep} step The body's step.
     * @param {CjsAvatarDoll} doll The doll to update.
     * @returns {void}
     */
    static update(data, step, doll)
    {
        const { body } = data;
        if (doll.model === null) return;
        for (const { carrier, path, model, build } of body.carriers) if (build) CjsAvatarBuildBody.setupCarrier(data, carrier, path, model, doll);
        if (body.head.build) CjsAvatarBuildBody.setupHead(data, doll);
        if (body.brow.build) CjsAvatarBuildBody.setupBrow(data, doll);

        const head = doll.GetUpdateSlot(body.head.path);
        doll.SetSlotLayers(data.archetype, CjsAvatarBuildBody.baseLayers(data, head === null ? [] : head.built));
    }

    /**
     * Nothing to do once an update is in (`CjsAvatarDoll.CommitUpdate`): the body's new slots are drawn from then on.
     * @param {CjsAvatarBuildData} data What the factory read for the update.
     * @param {CjsAvatarDataBuildStep} step The body's step.
     * @param {CjsAvatarDoll} doll The doll.
     * @returns {void}
     */
    static commit(data, step, doll)
    {
    }

    /**
     * The body's slots once an update is in, in the order a build joins their meshes (`CjsAvatarDoll.OrderMeshes`): each
     * carrier's, the generic head's, the brow carrier's (another foundation's is another path, so the old one is named no
     * more and goes, `CjsAvatarFactory._TakeOutUnnamed`), then the archetype's.
     * @param {CjsAvatarBuildData} data What the factory read: the body.
     * @param {CjsAvatarDataBuildStep} step The body's step.
     * @param {CjsAvatarDoll} doll The doll.
     * @returns {string[]}
     */
    static slotNames(data, step, doll)
    {
        const { body } = data, names = [];
        for (const { path } of body.carriers) names.push(path);
        names.push(body.head.path, body.brow.path, data.archetype);
        return names;
    }

    /**
     * The archetype's layers: the foundation's base layers (`CjsAvatarSources.getLayers` for the archetype) over its maps,
     * the eye meshes' own as the generic's `eyeRegion` (`eyeMaps`), then the lashes' layer (`lashLayer`).
     * @param {CjsAvatarBuildData} data What the factory read: the archetype's part and the foundation.
     * @param {Array<*>} head What the generic head's slot built; empty when the head did not load.
     * @returns {CjsAvatarLayer[]}
     */
    static baseLayers(data, head)
    {
        const read = data.parts.get(data.archetype);
        const maps = { ...data.foundation.bindings, [data.generic.eyeRegion]: CjsAvatarBuildBody.eyeMaps(data, head) };
        const layers = CjsAvatarSources.getLayers(read.part, read.partType, { ...read.source, foundation: maps });
        layers.push(CjsAvatarBuildBody.lashLayer(data));
        return layers;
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
     * lash meshes take that output and the eyelash maps of the generic's `lashMaps` (`setupHead`).
     *
     * Moved from `CjsPaperDollHeadComposer.composeLashes` (`CjsPaperDollHeadComposer.js:126-140`).
     * @param {CjsAvatarBuildData} data What the factory read for the build.
     * @returns {CjsAvatarLayer}
     */
    static lashLayer(data)
    {
        const { maps, colors } = data.lashes;
        return CjsAvatarSources.getOutputLayer(data.generic.targetOrder, data.generic.eyelashOutput, { texture: maps.detail, zone: maps.zones }, colors);
    }

    /**
     * Joins one body carrier's meshes to the doll in a slot named by its model's path, shown or not (`showCarrier`):
     * every carrier is built, so a garment that shows or hides one builds that carrier again (`update`); every
     * carrier's backing areas lose their cutout weight (`clearBackingCutout`); every area draws the generic's
     * `bodyEffects` replacement of the effect file it authors, where it has one (`CjsAvatarBuildLayer.swapEffects`), as
     * the client's baked characters draw every DoubleLinear area; every area takes the foundation's body
     * maps and the generic's `bodyMaps` over them, but those the binding table binds over for the group
     * (`CjsAvatarBuildLayer.unboundMaps`), and joins the body carriers' consumer group (`consumers`); and a nude
     * carrier's areas the composed cut mask clips take the generic's `cutMaskClipValue` (`cutMaskClipEffects`), the clip
     * today's Graphene switch turned on (`TrinityCharacter.js:601-626`).
     *
     * Moved from `CjsPaperDollInstance.PrepareBodyCarrierAssembly` (`CjsPaperDollInstance.js:485-507`) and Graphene's
     * body bindings (`TrinityCharacter.js:1443-1454`).
     * @adapted a garment's body piece that replaces a nude carrier whole, and a nude carrier's mesh a shown garment carries
     *   its own copy of, are compared by vertex positions (`CjsPaperDollInstance.js:729-738, 769-784`), which the
     *   synchronous build cannot read; both draw here.
     * @param {CjsAvatarBuildData} data What the factory read for the build.
     * @param {import("../CjsAvatarRules.js").CjsAvatarCarrier} carrier The carrier.
     * @param {string} path Its model's path, the slot's name.
     * @param {?CjsAvatarBuildModel} model Its meshes, or null when its model did not load.
     * @param {CjsAvatarDoll} doll The doll.
     * @returns {void}
     */
    static setupCarrier(data, carrier, path, model, doll)
    {
        if (model === null)
        {
            CcpLog.CCP_LOGERR("Avatar build: body carrier %s's model '%s' did not load; not drawn", carrier.path, path);
            return;
        }
        const generic = data.generic;

        CjsAvatarBuildBody.clearBackingCutout(model.meshes, generic);
        const slot = new CjsAvatarDollSlot();
        CjsAvatarBuildLayer.swapEffects(data, slot, CjsAvatarBuildLayer.effectsOf(model.meshes), generic.bodyEffects);

        const maps = { ...data.foundation.bindings.body };
        for (const entry of generic.bodyMaps) maps[entry.name] = entry.value;
        const effects = CjsAvatarBuildLayer.addModel(data, slot, doll, model.meshes, maps, CjsAvatarBuildBody.consumers.carriers, true);
        CjsAvatarBuildBody.showCarrier(carrier, model.meshes, generic);
        if (!carrier.garment)
        {
            for (const effect of CjsAvatarBuildBody.cutMaskClipEffects(effects, generic)) effect.SetParameter__Vector4(generic.cutMaskClipParameter, generic.cutMaskClipValue);
        }
        doll.SetSlot(path, slot);
    }

    /**
     * Joins the generic head's meshes to the doll, in a slot named by its model's path: every area first draws the
     * generic's `bodyEffects` replacement of the effect file it authors, where it has one
     * (`CjsAvatarBuildLayer.swapEffects`; the lashes, the eye shadow and the tear ducts, as the client's baked characters
     * draw them); its eye-wet area takes the borrowed effect, and every other area its maps: a skin mesh (the sex's
     * `headSkinMeshes`) the foundation's head maps and the support maps a fitted part takes; any other the generic head's support maps of the generic's
     * `headSupportMaps` channels, and then an eye mesh (the sex's `headEyeMeshes`) the generic's `eyeMaps`, any other the
     * support maps, a lash mesh (the sex's `headLashMeshes`) with the generic's `lashMaps` over them, each parameter the
     * eyelash map of its use (`headMaps`). Each mesh's areas join their consumer group (`consumers`): skin, eyes, lashes,
     * or the head's others, and take no map the binding table binds over for it (`CjsAvatarBuildLayer.unboundMaps`).
     *
     * Moved from Graphene's head build (`TrinityCharacter.js:1459-1505`) and `CjsPaperDollInstance.ResolveHeadMeshes`
     * and `PrepareEyeWetMaterial` (`CjsPaperDollInstance.js:553-583`).
     * @param {CjsAvatarBuildData} data What the factory read for the build.
     * @param {CjsAvatarDoll} doll The doll.
     * @returns {Array<*>} What the head's slot built (`eyeMaps` reads its eye meshes); empty when the head did not load.
     * @throws {Error} For a head without exactly one mesh of each of the sex's skin and eye mesh names.
     */
    static setupHead(data, doll)
    {
        const { body, sex } = data, model = body.head.model;
        if (model === null)
        {
            CcpLog.CCP_LOGERR("Avatar build: the generic head %s did not load; not drawn", body.head.path);
            return [];
        }

        const named = names => names.map(({ str: name }) =>
        {
            const found = model.meshes.filter(mesh => mesh.name === name);
            if (found.length !== 1) throw new Error("Expected one head mesh named " + name + ", found " + found.length);
            return found[0];
        });
        const skin = named(sex.headSkinMeshes), eyes = named(sex.headEyeMeshes), lashes = named(sex.headLashMeshes);
        const { consumers } = CjsAvatarBuildBody, slot = new CjsAvatarDollSlot();
        CjsAvatarBuildLayer.swapEffects(data, slot, CjsAvatarBuildLayer.effectsOf(model.meshes), data.generic.bodyEffects);

        // The eye-wet area draws the reference's effect, and takes nothing else.
        let wet = null;
        if (body.eyeWet === null) CcpLog.CCP_LOGERR("Avatar build: the eye-wet reference %s did not load; the eye-wet area keeps its own effect", sex.eyeWetReference);
        else
        {
            const borrow = body.eyeWet.borrow.head;
            wet = model.meshes.find(mesh => mesh.name === borrow.mesh);
            wet.GetAreas(borrow.batchType)[borrow.area].effect = body.eyeWet.effect;
        }

        const { head, eye, rest, lash } = CjsAvatarBuildBody.headMaps(data);
        for (const mesh of model.meshes)
        {
            const meshes = [ mesh ];
            if (mesh === wet)
            {
                mesh.display = true;
                doll.AddMeshes(slot, meshes);
            }
            else if (skin.includes(mesh)) CjsAvatarBuildLayer.addModel(data, slot, doll, meshes, head, consumers.skin, true);
            else if (eyes.includes(mesh)) CjsAvatarBuildLayer.addModel(data, slot, doll, meshes, eye, consumers.eyes, true);
            else if (lashes.includes(mesh)) CjsAvatarBuildLayer.addModel(data, slot, doll, meshes, lash, consumers.lashes, true);
            else CjsAvatarBuildLayer.addModel(data, slot, doll, meshes, rest, consumers.head, true);
        }
        doll.SetSlot(body.head.path, slot);
        return slot.built;
    }

    /**
     * The maps the generic head's meshes are handed by kind (`setupHead`): a skin mesh's, the foundation's head maps and
     * the support maps a fitted part takes; an eye mesh's, the generic head's support maps of the generic's
     * `headSupportMaps` channels with the generic's `eyeMaps` over them; any other's, those support maps and the fitted
     * part's; a lash mesh's, those with the generic's `lashMaps` over them, each parameter the eyelash map of its use.
     * @param {CjsAvatarBuildData} data What the factory read: the generic, the foundation, the support maps, the lashes.
     * @returns {{ head: Object<string, string>, eye: Object<string, string>, rest: Object<string, string>, lash: Object<string, string> }}
     */
    static headMaps(data)
    {
        const { generic, foundation } = data, support = data.supportMaps, head = { ...foundation.bindings.head, ...support }, other = {};
        for (const channel of generic.headSupportMaps) other[channel] = foundation.supportBindings[channel];
        const eye = { ...other }, rest = { ...other, ...support }, lash = { ...rest };
        for (const entry of generic.eyeMaps) eye[entry.name] = entry.value;
        for (const entry of generic.lashMaps) lash[entry.name] = data.lashes.maps[entry.value];
        return { head, eye, rest, lash };
    }

    /**
     * The eye meshes' own maps by channel, for each channel of the generic's `eyeRegion` outputs: the base of the
     * composed eyes (`CjsPaperDollEyesComposer.js:83-96`): the map an eye mesh is handed for the channel (`headMaps`),
     * else the one the first eye mesh (the sex's `headEyeMeshes`) among what the head's slot built authors. The eye
     * meshes do not take the maps the binding table binds over (`CjsAvatarBuildLayer.unboundMaps`), so these are read
     * from the maps handed, not the effect. Empty where the head built no eye mesh.
     * @param {CjsAvatarBuildData} data What the factory read: the generic and the sex.
     * @param {Array<*>} head What the generic head's slot built.
     * @returns {Object<string, string>}
     */
    static eyeMaps(data, head)
    {
        const { generic, sex } = data, own = {}, { eye } = CjsAvatarBuildBody.headMaps(data);
        let effect = null;
        for (const item of head)
        {
            if (!sex.headEyeMeshes.some(entry => entry.str === item.name)) continue;
            const effects = CjsAvatarBuildLayer.effectsOf([ item ]);
            if (effects.length === 0) continue;
            effect = effects[0];
            break;
        }
        if (effect === null) return own;

        for (const target of generic.targetOrder)
        {
            for (const output of target.outputs)
            {
                if (output.region === generic.eyeRegion) own[output.channel] = eye[output.channel] ?? effect.GetResourceByName(output.channel).resourcePath;
            }
        }
        return own;
    }

    /**
     * Joins the foundation's brow carrier's meshes to the doll, shown while a worn part type is the carrier's
     * (`carrier`, the eyebrows): every area draws the generic's `bodyEffects` replacement of the effect file it authors,
     * where it has one (`CjsAvatarBuildLayer.swapEffects`), and takes the brow carrier's maps (`browMaps`), but those
     * the binding table binds over for its group (`CjsAvatarBuildLayer.unboundMaps`), and joins the brow carrier's
     * consumer group, whose diffuse is the composed brow output. Its meshes and maps are one slot, named by its model's
     * path, so another eyebrow item builds the brow carrier again and the doll drops its links to the maps no effect
     * samples any more (`CjsAvatarDoll.SetSlot`).
     *
     * Moved from `CjsPaperDollInstance.CreateBrowAttachment` (`CjsPaperDollInstance.js:1496, 1552-1600`) and the
     * eyebrows' carrier material (`CjsPaperDollColorizedSource.js:253-259`, bound by Graphene's `headComposition.js:33`).
     * @param {CjsAvatarBuildData} data What the factory read for the build.
     * @param {CjsAvatarDoll} doll The doll.
     * @returns {void}
     */
    static setupBrow(data, doll)
    {
        const brow = data.body.brow;
        if (brow.model === null)
        {
            CcpLog.CCP_LOGERR("Avatar build: the brow carrier %s did not load; not drawn", brow.path);
            return;
        }
        const { consumers } = CjsAvatarBuildBody, slot = new CjsAvatarDollSlot();
        const maps = CjsAvatarBuildLayer.unboundMaps(data.generic, consumers.brow, CjsAvatarBuildBody.browMaps(data));
        CjsAvatarBuildLayer.swapEffects(data, slot, CjsAvatarBuildLayer.effectsOf(brow.model.meshes), data.generic.bodyEffects);
        const effects = CjsAvatarBuildLayer.addModel(data, slot, doll, brow.model.meshes, {}, consumers.brow, brow.shown);
        for (const effect of effects) slot.SetEffectTextures(effect, maps);
        doll.SetSlot(brow.path, slot);
    }

    /**
     * The brow carrier's maps: its support maps, then the worn carrier part's own maps of the generic's `browMaps`
     * channels (the part the factory read with the brow carrier, `brow.part`).
     * @param {CjsAvatarBuildData} data What the factory read: the brow carrier.
     * @returns {Object<string, string>} Each map's path, by parameter name.
     */
    static browMaps(data)
    {
        const { brow } = data.body, maps = { ...brow.supportBindings };
        if (brow.part === null || brow.part.source.maps === null) return maps;
        for (const role of brow.part.source.maps.roles) if (data.generic.browMaps.includes(role.property)) maps[role.property] = role.path;
        return maps;
    }

    /**
     * A nude carrier's cut-mask shells, by the generic's cut clip rule: the meshes whose every area is transparent with
     * the rule's influence parameter (`cutMaskClipInfluence`) above its threshold (`cutMaskClipAbove`). An area without an
     * effect (`CjsAvatarBuildLayer.effectsOf`) has no influence.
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
                if (area.effect === null) return false;
                const influence = area.effect.FindParameterByName(generic.cutMaskClipInfluence);
                return influence !== null && influence.GetValue() > generic.cutMaskClipAbove;
            }));
    }

    /**
     * Sets the backing areas' cutout weight by the generic's rule: each opaque and decal area whose cutout colour
     * parameter (`backingCutoutParameter`) has a weight above `backingCutoutAlpha` keeps its colour with that weight. An
     * area without an effect (`CjsAvatarBuildLayer.effectsOf`) has none to set.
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
            for (const areas of [ mesh.opaqueAreas, mesh.decalAreas ])
            {
                for (const area of areas)
                {
                    if (area.effect === null) continue;
                    const cutout = area.effect.FindParameterByName(generic.backingCutoutParameter);
                    if (cutout === null || cutout.value[3] <= generic.backingCutoutAlpha) continue;
                    cutout.SetValue(vec4.set(vec4_0, cutout.value[0], cutout.value[1], cutout.value[2], generic.backingCutoutAlpha));
                }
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
