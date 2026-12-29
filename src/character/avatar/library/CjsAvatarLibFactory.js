import { blue } from "#blue";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import * as CcpLog from "#logging";
import { normalizeResPath } from "#utils/path";
import { TriBatchType } from "#consts/graphics";
import { BeClasses } from "#exposure/registry";
import { TriTextureParameter } from "../../../trinity/shader/parameter/TriTextureParameter.js";
import { Tr2Vector4Parameter } from "../../../trinity/shader/parameter/Tr2Vector4Parameter.js";
import { Tr2FloatParameter } from "../../../trinity/shader/parameter/Tr2FloatParameter.js";
import { Tr2GrannyAnimation } from "../../../trinity/core/animation/Tr2GrannyAnimation.js";
import { Tr2SkinnedModel } from "../../trinity/trinityCore/Tr2SkinnedModel.js";
import { CjsAvatar } from "../CjsAvatar.js";
import { CjsAvatarDoll } from "../CjsAvatarDoll.js";
import { CjsAvatarDollSlot } from "../CjsAvatarDollSlot.js";
import { CjsAvatarPoseModifier } from "../animation/CjsAvatarPoseModifier.js";
import { CjsAvatarSources } from "../compose/CjsAvatarSources.js";
import { CjsAvatarCompositor } from "../compose/CjsAvatarCompositor.js";
import { CjsAvatarLibDataMgr } from "./CjsAvatarLibDataMgr.js";
import { CjsAvatarPlan } from "./CjsAvatarPlan.js";
import { CjsAvatarLibMorph } from "./CjsAvatarLibMorph.js";

/**
 * Builds avatars from part data, as the SOF builds a space object from a DNA: it resolves the part data into a plan
 * (`CreatePlan`), creates the avatar, its doll and the model the doll draws, runs one Setup per slot by the slot's
 * build kind, and poses the avatar. Synchronous: everything a build reads is library data the async door installed in
 * `dataMgr` first; the geometry and textures the built meshes name arrive through resMan and are asked for each frame
 * (`IsGood`).
 *
 * The Setups read the plan only. A part type whose build kind is empty draws nothing of its own (it is only baked).
 *
 * Build into an existing scene. A built area's effect binds the scene's variables (`SSAOMap`, the environment maps)
 * when it first maps its passes, and Carbon rebinds nothing when a variable is registered later
 * (`Tr2Effect.cpp:1462-1474`, `Tr2VariableStore.cpp:204-236`); the copied meshes' effects map during the build, so a
 * character built before its scene exists keeps the empty fallbacks and draws black. To check while debugging, look for
 * `SSAOMap` among the store's variables before building.
 *
 * Modelled on: EveSOF (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:179-310)
 * `BuildFromDNA` creates the DNA (`CreateDna`), the object (`CreateSpaceObject`), then sets it up concern by concern
 * (`SetupConsts`, `SetupMesh` and the rest); the data manager is the factory's (`EveSOF.dataMgr`, EveSOF_Blue.cpp:16).
 */
export class CjsAvatarLibFactory
{

    /** Each build kind's Setup, by method name. */
    static SETUP = {
        skinnedMesh: "SetupSkinnedMesh",
        hair: "SetupHair",
        [CjsAvatarPlan.BAKE]: "SetupBake",
        [CjsAvatarPlan.MORPH]: "SetupMorph"
    };

    /**
     * The consumer groups the archetype's head meshes join, by the sex's mesh lists they are chosen by (skin, eyes,
     * lashes) and the head's other meshes; the binding table's rows name these groups (`outputBindings`).
     */
    static HEAD_CONSUMERS = { skin: "headSkinMeshes", eyes: "headEyeMeshes", lashes: "headLashMeshes", head: "headMeshes" };

    /**
     * Whether a body or part area draws the effect the client's baked characters draw it with, where the generic's
     * `bodyEffects` or `garmentEffects` name one, with that effect's setup (`swapEffect`); off, every area draws the
     * effect it authors.
     *
     * Ours (the character baked effects). The old build registers the setting of this name
     * (`CjsAvatarBuildLayer.characterBakedEffects`); it becomes the registered setting here when the library replaces
     * the old build.
     */
    static characterBakedEffects = true;

    /** The consumer group of the nude body carriers, whose areas take the foundation's body maps. */
    static CARRIER_CONSUMER = "bodyCarriers";

    /** The consumer group of the brow carrier, whose areas take the brow maps (`getBrowMaps`). */
    static BROW_CONSUMER = "browCarrier";

    /** `TriBatchType` names by value, as the generic's area shader rules name batches. */
    static batchNames = Object.fromEntries(Object.entries(TriBatchType).map(entry => [ entry[1], entry[0] ]));

    /** Scratch for a scale write. */
    static scratch = { vec3_0: vec3.create(), vec4_0: vec4.create() };

    /** The map sizes, largest first, as `[ quality, file suffix ]`; the unsuffixed file is the 2k. */
    static TEXTURE_TIERS = [ [ "4k", "_4k" ], [ "2k", "" ], [ "512", "_512" ], [ "256", "_256" ] ];

    /**
     * The map size a bake takes (`4k`, `2k`, `512`, `256`), read when a character is built.
     *
     * Ours (character texture quality). Not registered yet: the old catalogue registers the
     * setting of this name (`CjsCharacterTextureRoles.characterTextureQuality`), and a name has one owner. This static
     * becomes the registered setting when the library replaces the catalogue.
     */
    static characterTextureQuality = "4k";

    /** The installed library the plans read. */
    dataMgr = new CjsAvatarLibDataMgr();

    /**
     * Resolves part data into a plan against the installed library.
     *
     * Modelled on: EveSOF::CreateDna (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:576-589)
     * @param {import("./CjsAvatarPartData.js").CjsAvatarPartData} partData The part data.
     * @param {number} [sceneInputs] The scene inputs the holder supplies (`CjsAvatar.SceneInputs`); the interior's by
     *   default. Build from the plan into a scene that already exists (see the class).
     * @returns {CjsAvatarPlan|null} The plan, or null when it is not valid.
     */
    CreatePlan(partData, sceneInputs = CjsAvatar.SceneInputs.SCENE_INPUTS_INTERIOR)
    {
        const plan = new CjsAvatarPlan();
        plan.Setup(partData, this.dataMgr, sceneInputs);
        return plan.IsValid() ? plan : null;
    }

    /**
     * Builds an avatar from part data.
     *
     * Modelled on: EveSOF::BuildFromDNA (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:179-310)
     * @param {import("./CjsAvatarPartData.js").CjsAvatarPartData} partData The part data.
     * @param {number} [sceneInputs] The scene inputs the holder supplies (`CjsAvatar.SceneInputs`); the interior's by
     *   default. Their scene must exist before the build, as a built effect binds the scene's variables only when it
     *   first maps (see the class).
     * @returns {CjsAvatar|null} The avatar, or null when the part data does not resolve.
     */
    BuildFromPartData(partData, sceneInputs = CjsAvatar.SceneInputs.SCENE_INPUTS_INTERIOR)
    {
        const plan = this.CreatePlan(partData, sceneInputs);
        if (plan === null) return null;

        const avatar = this.BuildFromPlan(plan);
        avatar.partData = partData;
        this.SetupScale(avatar, partData.scale);
        return avatar;
    }

    /**
     * Builds an avatar from a valid plan: the doll and its model, every slot by its build kind, the meshes that draw
     * first, the sole, then the avatar posed by its skeleton and showing the doll.
     *
     * @param {CjsAvatarPlan} plan The plan.
     * @returns {CjsAvatar} The avatar.
     */
    BuildFromPlan(plan)
    {
        const doll = new CjsAvatarDoll();
        doll.model = CjsAvatarLibFactory.createModel(plan.sexData);
        doll.SetDebugData(plan.genericData);

        const first = [];
        for (const slot of plan.slots.values())
        {
            if (slot.buildKind === "") continue;
            this[CjsAvatarLibFactory.SETUP[slot.buildKind]](plan, slot, doll, first);
        }
        this.SetupBindings(plan, doll);
        doll.MoveMeshesFirst(first);
        this.SetupSole(plan, doll);
        // What the doll draws was built from, which a later difference compares with (`BuildDifference`).
        doll.build = plan;

        const avatar = new CjsAvatar();
        avatar.sceneInputs = plan.sceneInputs;
        this.SetupAnimation(plan, avatar);
        avatar.SetFrontDoll(doll);
        return avatar;
    }

    /**
     * Builds the difference between what an avatar's doll was built from and a new plan into the doll, beside what it
     * draws: each slot the plans differ in (`CjsAvatarPlan.compare`, against the doll's update build, `GetUpdateBuild`)
     * is set up again by its build kind between `CjsAvatarDoll.StartUpdate` and `EndUpdate`, each slot the new plan no
     * longer has is taken out, the morph sets up a source for each new Granny file (`CjsAvatarLibMorph.update`), and the
     * outputs are bound again (`SetupBindings`). The new slots replace the drawn ones once they are good
     * (`CjsAvatar.SetLOD`, `CjsAvatarDoll.CommitUpdate`), at once where the update holds none; then the commit runs: the
     * morph bakes where the change reaches it (`CjsAvatarLibMorph.commit`), and the doll keeps the new plan as what it
     * was built from (`CjsAvatarDoll.build`). A slot the plans agree on is the same object after.
     *
     * The old build's update (`CjsAvatarFactory.UpdateSlots`, `commitUpdate`), reading the plans.
     * Modelled on: EveModularObjectModifier::AddHull (trinity/trinity/Eve/SpaceObject/Children/EveModularObjectModifier.cpp:94-99)
     * A built object's part built again into it through the factory (`EveSOF::BuildChild`).
     * @param {CjsAvatar} avatar The avatar, built by this factory.
     * @param {CjsAvatarPlan} plan The new plan.
     * @returns {void}
     */
    BuildDifference(avatar, plan)
    {
        const doll = avatar.GetFrontDoll(), changed = CjsAvatarPlan.compare(doll.GetUpdateBuild(), plan);
        doll.StartUpdate();

        const first = [], morph = plan.slots.get(CjsAvatarPlan.MORPH);
        for (const [ name, slot ] of plan.slots)
        {
            if (!changed.includes(name) || slot.buildKind === "" || slot === morph) continue;
            this[CjsAvatarLibFactory.SETUP[slot.buildKind]](plan, slot, doll, []);
        }
        for (let i = 0; i < changed.length; i++) if (!plan.slots.has(changed[i])) doll.RemoveSlot(changed[i]);
        // A plan with no morph slot (no archetype) leaves the doll's sources and their baked geometry as they are.
        if (morph !== undefined) CjsAvatarLibMorph.update(plan, morph, doll);
        this.SetupBindings(plan, doll);
        this.SetupSole(plan, doll);

        // The update's meshes join the model with the first slots' (hair) ahead of the rest, as a build orders them.
        for (const [ name, slot ] of plan.slots) if (slot.buildKind === "hair") first.push(name);
        const order = [ ...first ];
        for (const name of plan.slots.keys()) if (!first.includes(name)) order.push(name);
        doll.EndUpdate(CjsAvatarLibFactory.commitDifference, plan, plan, order);
    }

    /**
     * What runs once a difference's slots are in the doll (`CjsAvatarDoll.CommitUpdate`): the morph bakes the sources the
     * change reaches (`CjsAvatarLibMorph.commit`).
     *
     * The old build's commit (`CjsAvatarFactory.commitUpdate`).
     * @param {CjsAvatarDoll} doll The doll, its update in.
     * @param {CjsAvatarPlan} plan The plan built.
     * @returns {void}
     */
    static commitDifference(doll, plan)
    {
        const morph = plan.slots.get(CjsAvatarPlan.MORPH);
        if (morph !== undefined) CjsAvatarLibMorph.commit(plan, morph, doll);
    }

    /**
     * The model a doll draws: the sex's skeleton, with the skeleton name and skin scale its body model authors. Every
     * slot's meshes join it.
     *
     * @param {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibSexData} sexData The sex.
     * @returns {Tr2SkinnedModel} A new model, holding no meshes.
     */
    static createModel(sexData)
    {
        const model = new Tr2SkinnedModel();
        model.geometryResPath = sexData.skeletonResFilePath;
        model.skeletonName = sexData.skeletonName;
        vec3.copy(model.skinScale, sexData.skinScale);
        return model;
    }

    /**
     * A skinned part: a copy of each mesh of its part's model, which initializes the mesh, its areas and their effects,
     * so each requests what it names through resMan; the meshes join the doll's model in the slot's doll slot.
     *
     * Modelled on: EveSOF::SetupMesh (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:698-715)
     * @param {CjsAvatarPlan} plan The plan.
     * @param {import("./CjsAvatarPlan.js").CjsAvatarPlanSlot} slot The slot.
     * @param {CjsAvatarDoll} doll The doll.
     * @param {string[]} first The slots whose meshes draw first.
     * @returns {CjsAvatarDollSlot} The doll slot.
     */
    SetupSkinnedMesh(plan, slot, doll, first)
    {
        const source = slot.part.model.meshes, meshes = [];
        for (let i = 0; i < source.length; i++) meshes.push(blue.classes.CloneTo(source[i]));

        const dollSlot = new CjsAvatarDollSlot();
        this.SetupShaders(plan, slot, meshes, doll, dollSlot);
        // The archetype's head is drawn unless a drawn part occludes it (the plan's `foundationShown`); it still bakes.
        if (slot.reads[0].shown === false) for (let i = 0; i < meshes.length; i++) meshes[i].display = false;
        doll.AddMeshes(dollSlot, meshes);
        doll.SetSlot(slot.name, dollSlot);
        return dollSlot;
    }

    /**
     * Sets up the areas of a slot's copied meshes: each area's effect takes the generic's area shader data for its
     * shader (`getAreaValues`, `setupEffect`), an area its part type's batch rows pick is drawn in their batch type
     * (`getDrawBatchType`; hair's row draws its `^hairshader_` areas transparent), and each effect joins the consumer
     * group the binding table binds composed outputs to (`getConsumer`, `CjsAvatarDoll.AddConsumers`); an area its part
     * type routes to no group is not drawn. Each effect also takes the foundation's maps by path, held in the doll slot
     * (`CjsAvatarDollSlot.SetEffectTextures`): the archetype's head meshes their head group's, the carriers the body's,
     * any other part the garments' (`getSupportMaps`), less each parameter an output binds for the group its part type
     * names (`unboundMaps`), as the old build handed them (`CjsAvatarBuildLayer.addModel`). The generic head's eye-wet
     * mesh (the sex's `eyeWetMesh`) draws a copy of the sex's eye-wet effect on its first area of the generic's
     * `eyeWetBatch` and takes no maps or group, as the old head did (`CjsAvatarBuildBody.setupHead`).
     *
     * Modelled on: EveSOF::SetupShaders (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:2364-2389)
     * Carbon fills each batch's areas with new effects from the hull's data (`FillMeshAreaVector`, EveSOF.cpp:816-883);
     * a part's areas come authored in its model, so each copied area's effect is set up in place.
     * @param {CjsAvatarPlan} plan The plan: the generic it was set up against.
     * @param {import("./CjsAvatarPlan.js").CjsAvatarPlanSlot} slot The slot.
     * @param {import("../../../trinity/core/mesh/Tr2Mesh.js").Tr2Mesh[]} meshes Its copied meshes.
     * @param {CjsAvatarDoll} doll The doll, whose consumer groups the areas' effects join.
     * @param {CjsAvatarDollSlot} dollSlot The doll slot the meshes join, which holds the maps they take.
     * @returns {void}
     */
    SetupShaders(plan, slot, meshes, doll, dollSlot)
    {
        const generic = plan.genericData, partType = slot.reads[0].partType, moves = [], consumers = new Map();
        const support = CjsAvatarLibFactory.getPlanSupportMaps(plan);
        const brow = partType.consumer === CjsAvatarLibFactory.BROW_CONSUMER ? CjsAvatarLibFactory.getPlanBrowMaps(plan) : null;
        const carrier = partType.consumer === CjsAvatarLibFactory.CARRIER_CONSUMER, nude = carrier && !generic.bodyCarrierGarmentDependants.includes(partType.name);
        if (carrier) CjsAvatarLibFactory.clearBackingCutout(generic, meshes);

        // The generic head's eye-wet mesh draws the sex's eye-wet effect on its first area of the eye-wet batch, and takes
        // nothing else; without the effect it is set up as any other.
        const sexData = plan.sexData, wetBatch = TriBatchType[generic.eyeWetBatch];
        if (partType.archetype && sexData.eyeWetEffect === null) CcpLog.CCP_LOGERR("Character library: %s has no eye-wet effect; the eye-wet area keeps its own", sexData.name);
        for (let i = 0; i < meshes.length; i++)
        {
            const mesh = meshes[i];
            const wet = partType.archetype && sexData.eyeWetEffect !== null && mesh.name === sexData.eyeWetMesh;
            for (let batchType = 0; batchType < TriBatchType.TRIBATCHTYPE_COUNT_OF_BATCH_TYPES; batchType++)
            {
                const areas = mesh.GetAreas(batchType);
                if (areas === undefined) continue;

                for (let j = 0; j < areas.length; j++)
                {
                    const area = areas[j];
                    if (wet && batchType === wetBatch && j === 0)
                    {
                        area.effect = blue.classes.CloneTo(sexData.eyeWetEffect);
                        continue;
                    }
                    if (area.effect === null) continue;

                    const values = CjsAvatarLibFactory.getAreaValues(generic, area.effect, partType.name, batchType);
                    if (values !== null)
                    {
                        // The effect is a copy, already initialized: a texture is requested through the slot, which holds it.
                        CjsAvatarLibFactory.setupEffect(area.effect, values.parameters);
                        dollSlot.SetEffectTextures(area.effect, values.textures);
                    }
                    if (CjsAvatarLibFactory.characterBakedEffects) CjsAvatarLibFactory.swapEffect(generic, CjsAvatarLibFactory.getSwapEffects(generic, partType), area.effect, dollSlot);

                    const drawBatchType = CjsAvatarLibFactory.getDrawBatchType(partType.areaBatches, area.effect.name, batchType);
                    if (drawBatchType !== batchType) moves.push({ mesh, area, batchType, drawBatchType });

                    if (wet) continue;
                    const consumer = CjsAvatarLibFactory.getConsumer(plan.sexData, partType, mesh.name, values === null ? null : values.region, drawBatchType);
                    if (brow !== null) dollSlot.SetEffectTextures(area.effect, CjsAvatarLibFactory.unboundMaps(generic, partType.consumer, brow));
                    else if (support !== null) dollSlot.SetEffectTextures(area.effect, CjsAvatarLibFactory.getAreaMaps(generic, support, partType, consumer));
                    if (consumer === null) area.display = false;
                    else if (consumer !== "")
                    {
                        if (!consumers.has(consumer)) consumers.set(consumer, []);
                        consumers.get(consumer).push(area.effect);
                        if (plan.sceneInputs === CjsAvatar.SceneInputs.SCENE_INPUTS_V5) CjsAvatarLibFactory.setSpaceReflection(generic, consumer, area.effect);
                    }
                }
            }
        }

        for (let i = 0; i < moves.length; i++)
        {
            const move = moves[i];
            move.mesh.RemoveArea(move.batchType, move.area);
            move.mesh.AddArea(move.drawBatchType, move.area);
        }
        if (nude) CjsAvatarLibFactory.setupNudeCarrier(generic, meshes);
        if (plan.sceneInputs === CjsAvatar.SceneInputs.SCENE_INPUTS_V5) CjsAvatarLibFactory.pickSceneEntries(generic, meshes);
        if (consumers.size > 0) doll.AddConsumers(consumers);
    }

    /**
     * The swap table an area's part type draws its areas by: the body's (`bodyEffects`) for the archetype's head, the
     * carriers and the brow carrier, the mesh dependants' (`meshDependantEffects`) for a mesh dependant (a part type whose
     * consumer group is a dependant's path), the garments' (`garmentEffects`) for any other part.
     *
     * Ours: the old build's per-class tables (`CjsAvatarBuildBody`, `CjsAvatarFactory._ReadPartSource`).
     * @param {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibGenericData} generic The plan's generic.
     * @param {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibPartTypeData} partType The area's part type.
     * @returns {Array<{ name: string, value: string }>} Each authored effect path (`name`) and the path drawn instead.
     */
    static getSwapEffects(generic, partType)
    {
        const body = partType.archetype || partType.consumer === CjsAvatarLibFactory.CARRIER_CONSUMER || partType.consumer === CjsAvatarLibFactory.BROW_CONSUMER;
        if (body) return generic.bodyEffects;
        return generic.meshDependants.some(entry => entry.path === partType.consumer) ? generic.meshDependantEffects : generic.garmentEffects;
    }

    /**
     * Draws an area with the effect a swap table names for the one it authors, compared in the catalogue's form
     * (`normalizeResPath`), and gives it the generic's setup for that effect (`swapEffectSetups`): its textures through
     * the doll slot that holds them, and its Vector4 parameters. An area the table names nothing for keeps its effect.
     *
     * Ours: the old build's (`CjsAvatarBuildLayer.swapEffects`).
     * @param {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibGenericData} generic The plan's generic.
     * @param {Array<{ name: string, value: string }>} replacements The swap table.
     * @param {import("../../../trinity/shader/Tr2Effect.js").Tr2Effect} effect The area's effect.
     * @param {CjsAvatarDollSlot} dollSlot The doll slot that holds the area's textures.
     * @returns {void}
     */
    static swapEffect(generic, replacements, effect, dollSlot)
    {
        const path = normalizeResPath(effect.effectFilePath), replacement = replacements.find(entry => entry.name === path);
        if (replacement === undefined) return;
        effect.SetEffectPathName(replacement.value);

        const setup = generic.swapEffectSetups.find(entry => entry.effect === replacement.value);
        if (setup === undefined) return;
        const textures = {};
        for (let i = 0; i < setup.textures.length; i++) textures[setup.textures[i].name] = setup.textures[i].resFilePath;
        dollSlot.SetEffectTextures(effect, textures);
        for (let i = 0; i < setup.parameters.length; i++) effect.SetParameter__Vector4(setup.parameters[i].name, setup.parameters[i].value);
    }

    /**
     * Under V5 scene inputs, gives an effect its consumer group's environment reflection response
     * (`MaterialSpaceReflection`, the generic's `spaceReflections`); a group no row keys sets none.
     *
     * Ours (the V5 character entries), as `CjsAvatarBuildLayer.addConsumers` set it.
     * @param {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibGenericData} generic The plan's generic.
     * @param {string} consumer The effect's consumer group.
     * @param {import("../../../trinity/shader/Tr2Effect.js").Tr2Effect} effect The effect.
     * @returns {void}
     */
    static setSpaceReflection(generic, consumer, effect)
    {
        const row = generic.spaceReflections.find(entry => entry.name === consumer);
        if (row !== undefined) effect.SetParameter__Vector4("MaterialSpaceReflection", row.value);
    }

    /**
     * Points each area of the meshes whose effect a V5 row keys, by its effect path in the catalogue's form
     * (`normalizeResPath`), at that row's entry, or at its transparent entry where the area is in its mesh's transparent
     * list, once the areas are in the batches they are drawn in. Run for a plan set up for V5 scene inputs only; for the
     * interior's the areas draw the shipped effects.
     *
     * Ours (the V5 character entries), as `CjsAvatarBuildLayer.pickSceneEntries` picked them.
     * @param {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibGenericData} generic The plan's generic: its `v5Effects`.
     * @param {import("../../../trinity/core/mesh/Tr2Mesh.js").Tr2Mesh[]} meshes The meshes.
     * @returns {void}
     */
    static pickSceneEntries(generic, meshes)
    {
        const rows = generic.v5Effects;
        for (let i = 0; i < meshes.length; i++)
        {
            const mesh = meshes[i], transparent = mesh.GetAreas(TriBatchType.TRIBATCHTYPE_TRANSPARENT), areas = mesh.GetAllAreas();
            for (let j = 0; j < areas.length; j++)
            {
                const area = areas[j];
                if (area.effect === null) continue;

                const file = normalizeResPath(area.effect.effectFilePath), row = rows.find(entry => entry.effect === file);
                if (row !== undefined) area.effect.SetEffectPathName(transparent.includes(area) ? row.transparentEntry : row.entry);
            }
        }
    }

    /**
     * Sets a body carrier's backing areas' cutout weight by the generic's rule: each opaque and decal area whose cutout
     * colour parameter (`backingCutoutParameter`) has a weight above `backingCutoutAlpha` keeps its colour with that
     * weight, so the backing draws the composite instead of darkening towards its cutout colour.
     *
     * Ours: the old build's (`CjsAvatarBuildBody.clearBackingCutout`), run on every carrier before its areas swap.
     * @param {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibGenericData} generic The plan's generic.
     * @param {import("../../../trinity/core/mesh/Tr2Mesh.js").Tr2Mesh[]} meshes The carrier's copied meshes.
     * @returns {void}
     */
    static clearBackingCutout(generic, meshes)
    {
        const { vec4_0 } = CjsAvatarLibFactory.scratch;
        for (let i = 0; i < meshes.length; i++)
        {
            const lists = [ meshes[i].opaqueAreas, meshes[i].decalAreas ];
            for (let j = 0; j < lists.length; j++)
            {
                for (let k = 0; k < lists[j].length; k++)
                {
                    const effect = lists[j][k].effect;
                    if (effect === null) continue;
                    const cutout = effect.FindParameterByName(generic.backingCutoutParameter);
                    if (cutout === null || cutout.value[3] <= generic.backingCutoutAlpha) continue;
                    cutout.SetValue(vec4.set(vec4_0, cutout.value[0], cutout.value[1], cutout.value[2], generic.backingCutoutAlpha));
                }
            }
        }
    }

    /**
     * A nude carrier's cut-mask rules: each effect holding the generic's mask resource (`cutMaskClipResource`) whose
     * influence parameter (`cutMaskClipInfluence`) is above its threshold (`cutMaskClipAbove`) takes the clip value
     * (`cutMaskClipParameter`, `cutMaskClipValue`), so the composed cut mask clips it; and each of its cut-mask shells,
     * a mesh whose every area is transparent with the influence above the threshold, draws only where `shellsDraw`
     * says. A garment's own body piece takes neither.
     *
     * Ours: the old build's (`CjsAvatarBuildBody.cutMaskClipEffects`, `carrierShells`, `showCarrier`).
     * @param {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibGenericData} generic The plan's generic.
     * @param {import("../../../trinity/core/mesh/Tr2Mesh.js").Tr2Mesh[]} meshes The carrier's copied meshes.
     * @returns {void}
     */
    static setupNudeCarrier(generic, meshes)
    {
        const influenced = effect =>
        {
            const influence = effect.FindParameterByName(generic.cutMaskClipInfluence);
            return influence !== null && influence.GetValue() > generic.cutMaskClipAbove;
        };
        for (let i = 0; i < meshes.length; i++)
        {
            const mesh = meshes[i], areas = mesh.GetAllAreas();
            for (let j = 0; j < areas.length; j++)
            {
                const effect = areas[j].effect;
                if (effect !== null && effect.GetResourceByName(generic.cutMaskClipResource) !== null && influenced(effect))
                {
                    effect.SetParameter__Vector4(generic.cutMaskClipParameter, generic.cutMaskClipValue);
                }
            }

            const shell = mesh.opaqueAreas.length === 0 && mesh.decalAreas.length === 0 && mesh.transparentAreas.length > 0
                && mesh.transparentAreas.every(area => area.effect !== null && influenced(area.effect));
            if (shell && !generic.shellsDraw) mesh.display = false;
        }
    }

    /**
     * The foundation's maps for a plan (`getSupportMaps`), from its archetype's part at the character texture quality;
     * null for a plan with no archetype.
     *
     * @param {CjsAvatarPlan} plan The plan.
     * @returns {{ supportMaps: Object<string, string>, head: Object<string, string>, eye: Object<string, string>,
     *   rest: Object<string, string>, lash: Object<string, string>, body: Object<string, string> }|null}
     */
    static getPlanSupportMaps(plan)
    {
        for (const slot of plan.slots.values())
        {
            if (slot.part !== null && slot.reads[0].partType.archetype)
            {
                return CjsAvatarLibFactory.getSupportMaps(plan.genericData, slot.part, CjsAvatarLibFactory.characterTextureQuality);
            }
        }
        return null;
    }

    /**
     * The brow carrier's maps for a plan (`getBrowMaps`): from its archetype's part and the drawn part whose part type
     * dresses the brow carrier (`carrier`), or none, at the character texture quality.
     *
     * @param {CjsAvatarPlan} plan The plan, which shows the brow carrier only with an archetype.
     * @returns {Object<string, string>} Each map's res path, by parameter.
     */
    static getPlanBrowMaps(plan)
    {
        let archetype = null, dresser = null;
        for (const slot of plan.slots.values())
        {
            if (slot.part === null) continue;
            const partType = slot.reads[0].partType;
            if (partType.archetype) archetype = slot.part;
            if (partType.carrier) dresser = slot.part;
        }
        return CjsAvatarLibFactory.getBrowMaps(plan.genericData, archetype, dresser, CjsAvatarLibFactory.characterTextureQuality);
    }

    /**
     * The foundation's maps an area takes by path, by parameter: an archetype head mesh's by its head group (skin, eyes,
     * lashes, the rest), a carrier's the body's, any other part's the garments'; less each parameter an output binds for
     * the group the maps were handed for (the head group, or the part type's own `consumer`), so an area routed by
     * region afterwards takes them all.
     *
     * Ours: the old build's per-class maps (`CjsAvatarBuildBody.headMaps`, `setupCarrier`, `CjsAvatarBuildGarment`).
     * @param {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibGenericData} generic The plan's generic.
     * @param {object} support The plan's foundation maps (`getPlanSupportMaps`).
     * @param {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibPartTypeData} partType The area's part type.
     * @param {string|null} consumer The group the area joined (`getConsumer`).
     * @returns {Object<string, string>} Each map's res path, by parameter.
     */
    static getAreaMaps(generic, support, partType, consumer)
    {
        const head = CjsAvatarLibFactory.HEAD_CONSUMERS;
        if (partType.archetype)
        {
            const maps = consumer === head.skin ? support.head : consumer === head.eyes ? support.eye : consumer === head.lashes ? support.lash : support.rest;
            return CjsAvatarLibFactory.unboundMaps(generic, consumer, maps);
        }
        if (partType.consumer === CjsAvatarLibFactory.CARRIER_CONSUMER) return CjsAvatarLibFactory.unboundMaps(generic, partType.consumer, support.body);
        return CjsAvatarLibFactory.unboundMaps(generic, partType.consumer, support.supportMaps);
    }

    /**
     * The maps a consumer group's effects take by path: those handed, less each parameter a row of the generic's binding
     * table binds a composed output to for that group, so no slot requests or keeps alive a map nothing samples. All of
     * them for no group ("").
     *
     * The old build's (`CjsAvatarBuildLayer.unboundMaps`).
     * @param {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibGenericData} generic The plan's generic: its `outputBindings`.
     * @param {string} consumer The group's name, or "".
     * @param {Object<string, string>} maps Each map's res path, by parameter.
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
     * The consumer group an area's effect joins: for the archetype, the head group its mesh is listed in by the sex
     * (`HEAD_CONSUMERS`); for a part type with area rows, the group of the first row whose region is the area's atlas
     * region and whose batch type, where it names one, is the one the area is drawn in, or null for none, so the area is
     * not drawn; for any other, its part type's group ("" for none).
     *
     * Ours: the binding table's groups are data, as `CjsAvatarBuildLayer.addAreaConsumers` and
     * `CjsAvatarBuildBody.setupHead` routed them.
     * @param {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibSexData} sexData The sex: its head mesh lists.
     * @param {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibPartTypeData} partType The area's part type.
     * @param {string} meshName The name of the area's mesh.
     * @param {string|null} region The area's atlas region, or null for none.
     * @param {number} drawBatchType The batch type the area is drawn in.
     * @returns {string|null} The group, "" for none, or null for an area not drawn.
     */
    static getConsumer(sexData, partType, meshName, region, drawBatchType)
    {
        const head = CjsAvatarLibFactory.HEAD_CONSUMERS;
        if (partType.archetype)
        {
            if (sexData.headSkinMeshes.includes(meshName)) return head.skin;
            if (sexData.headEyeMeshes.includes(meshName)) return head.eyes;
            if (sexData.headLashMeshes.includes(meshName)) return head.lashes;
            return head.head;
        }
        if (partType.areaConsumers.length === 0) return partType.consumer;

        for (let i = 0; i < partType.areaConsumers.length; i++)
        {
            const row = partType.areaConsumers[i];
            if (row.region === region && (row.batchType === "" || TriBatchType[row.batchType] === drawBatchType)) return row.consumer;
        }
        return null;
    }

    /**
     * The textures and Vector4 parameters an area's effect takes that it does not already author: its shader's generic
     * defaults where the area leaves a slot empty, its authored values, its texture placement (`textureAtlasParameter`)
     * moved into the atlas region it lies in (`placeInRegion`), then each of the shader's rules that picks the area by
     * its part type, its authored batch type and its region.
     *
     * Modelled on: EveSOF::FillMeshAreaVector (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:816-883)
     * Carbon logs and stops filling when the generic has no data for a shader; an area here keeps its authored effect.
     * @param {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibGenericData} generic The installed generic.
     * @param {import("../../../trinity/shader/Tr2Effect.js").Tr2Effect} effect The area's effect.
     * @param {string} category The part type of the part the area belongs to.
     * @param {number} batchType The batch type the area authors.
     * @returns {{ region: string|null, textures: Object<string, string>, parameters: Object<string, number[]> }|null}
     *   The atlas region its placement lies in (null for none) and what to set; null when the generic has no data for
     *   the effect's shader.
     */
    static getAreaValues(generic, effect, category, batchType)
    {
        const shader = CjsAvatarLibFactory.shaderName(effect.effectFilePath);
        const data = generic.areaShaders.find(row => row.shader === shader);
        if (data === undefined)
        {
            CcpLog.CCP_LOGERR("CjsAvatarLibFactory.getAreaValues: couldn't find generic info for shader %s", shader);
            return null;
        }

        // A float parameter reads as Carbon's repeated-component Vector4 (AddParameterFloat).
        const authoredTextures = {}, authored = {}, floats = new Set();
        for (let i = 0; i < effect.resources.length; i++)
        {
            const texture = BeClasses.DynamicCast(effect.resources[i], TriTextureParameter);
            if (texture !== null) authoredTextures[texture.name] = texture.resourcePath;
        }
        for (let i = 0; i < effect.parameters.length; i++)
        {
            const parameter = effect.parameters[i];
            const vector = BeClasses.DynamicCast(parameter, Tr2Vector4Parameter), scalar = BeClasses.DynamicCast(parameter, Tr2FloatParameter);
            if (vector !== null) authored[parameter.name] = Array.from(vector.value);
            else if (scalar !== null)
            {
                const x = scalar.GetValue();
                authored[parameter.name] = [ x, x, x, x ];
                floats.add(parameter.name);
            }
        }

        const textures = {}, parameters = {};
        for (let i = 0; i < data.defaultTextures.length; i++) textures[data.defaultTextures[i].name] = data.defaultTextures[i].resFilePath;
        for (const name in authoredTextures) if (authoredTextures[name] !== "") textures[name] = authoredTextures[name];
        for (let i = 0; i < data.defaultParameters.length; i++) parameters[data.defaultParameters[i].name] = data.defaultParameters[i].value;
        for (const name in authored) parameters[name] = authored[name];

        const rect = authored[generic.textureAtlasParameter];
        const placement = rect === undefined ? null : CjsAvatarLibFactory.placeInRegion(generic, rect);
        if (placement !== null) parameters[generic.textureAtlasParameter] = placement.transform;

        const batch = CjsAvatarLibFactory.batchNames[batchType], region = placement === null ? null : placement.region;
        for (let i = 0; i < data.rules.length; i++)
        {
            const rule = data.rules[i];
            if (rule.categories.length > 0 && !rule.categories.includes(category)) continue;
            if (rule.batches.length > 0 && !rule.batches.includes(batch)) continue;
            if (rule.regions.length > 0 && !rule.regions.includes(region)) continue;
            for (let j = 0; j < rule.parameters.length; j++) parameters[rule.parameters[j].name] = rule.parameters[j].value;
        }

        const values = { region, textures: {}, parameters: {} };
        for (const name in textures) if (authoredTextures[name] !== textures[name]) values.textures[name] = textures[name];
        for (const name in parameters)
        {
            const value = parameters[name], own = authored[name];
            const holds = own !== undefined && (floats.has(name) ? own[0] === Math.fround(value[0])
                : own[0] === Math.fround(value[0]) && own[1] === Math.fround(value[1]) && own[2] === Math.fround(value[2]) && own[3] === Math.fround(value[3]));
            if (!holds) values.parameters[name] = value;
        }
        return values;
    }

    /**
     * Sets an area effect's Vector4 parameters, adding each it does not author. Its textures go through the doll slot
     * that holds them (`CjsAvatarDollSlot.SetEffectTextures`), which requests them: the effect is a copy the copy has
     * initialized, so a path written on a texture parameter would request nothing.
     *
     * @adapted a parameter is a dynamic Vector4 that replaces the authored one: Carbon adds a constant parameter
     *   (`AddParameterVector4`, Tr2Effect.cpp:484-497) beside an authored dynamic one, and a paper doll area's `.black`
     *   authors its `TransformUV0`, which must take the area's placement.
     * @param {import("../../../trinity/shader/Tr2Effect.js").Tr2Effect} effect The effect.
     * @param {Object<string, number[]>} values Each parameter's value, by name.
     * @returns {void}
     * @throws {TypeError} For a parameter the effect authors as another type.
     */
    static setupEffect(effect, values)
    {
        const parameters = effect.parameters;
        effect.StartUpdate();
        for (const name in values)
        {
            const existing = parameters.find(parameter => parameter.name === name);
            let parameter = existing === undefined ? null : BeClasses.DynamicCast(existing, Tr2Vector4Parameter);
            if (existing !== undefined && parameter === null) throw new TypeError("Character area parameter is not a Tr2Vector4Parameter: " + name);
            if (parameter === null)
            {
                parameter = new Tr2Vector4Parameter();
                parameter.name = name;
                parameters.Append(parameter);
            }
            parameter.value.set(values[name]);
        }
        effect.EndUpdate();
    }

    /**
     * The atlas region an authored texture placement (u0, v0, u1, v1) lies in, within the generic's tolerance, and the
     * placement relative to it; the whole texture is the `identity` region.
     *
     * Ours: the character shaders sample one atlas per region (the character area shader rules).
     * @param {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibGenericData} generic The installed generic.
     * @param {number[]} rect The authored placement.
     * @returns {{ region: string, transform: number[] }|null} The region and the placement in it, or null for none.
     */
    static placeInRegion(generic, rect)
    {
        const tolerance = generic.textureAtlasTolerance, near = (a, b) => Math.abs(a - b) < tolerance;
        if (near(rect[0], 0) && near(rect[1], 0) && near(rect[2], 1) && near(rect[3], 1)) return { region: "identity", transform: [ 0, 0, 1, 1 ] };

        for (let i = 0; i < generic.textureAtlas.length; i++)
        {
            const row = generic.textureAtlas[i], u0 = row.value[0], v0 = row.value[1], u1 = row.value[2], v1 = row.value[3];
            if (rect[0] < u0 - tolerance || rect[1] < v0 - tolerance || rect[2] > u1 + tolerance || rect[3] > v1 + tolerance) continue;
            const width = u1 - u0, height = v1 - v0;
            return { region: row.name, transform: [ (rect[0] - u0) / width, (rect[1] - v0) / height, (rect[2] - u0) / width, (rect[3] - v0) / height ] };
        }
        return null;
    }

    /**
     * The batch type an area is drawn in: that of the first of its part type's batch rows whose effect pattern matches
     * the area effect's name and whose batch type, where it names one, is the area's authored one; else its own.
     *
     * Ours: the shipped character-select hair (`res:/graphics/character/unique/characterselect/<name>/unique.black`)
     * draws a hair style's areas in other batches than its `.black` authors.
     * @param {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibAreaBatchData[]} rows The part type's batch rows.
     * @param {string} effectName The area effect's name.
     * @param {number} batchType The batch type the area authors.
     * @returns {number} The `TriBatchType` it is drawn in.
     */
    static getDrawBatchType(rows, effectName, batchType)
    {
        for (let i = 0; i < rows.length; i++)
        {
            const row = rows[i];
            if (row.effect !== "" && !new RegExp(row.effect, "u").test(effectName)) continue;
            if (row.batchType !== "" && TriBatchType[row.batchType] !== batchType) continue;
            return TriBatchType[row.drawBatchType];
        }
        return batchType;
    }

    /**
     * The shader file name the generic keys area shader data by: the effect path's file name, lowercase.
     *
     * @param {string} effectFilePath The effect's path.
     * @returns {string} Its file name, lowercase.
     */
    static shaderName(effectFilePath)
    {
        return effectFilePath.slice(effectFilePath.lastIndexOf("/") + 1).toLowerCase();
    }

    /**
     * Hair: a skinned part whose meshes draw before every other slot's.
     *
     * Ours: Carbon ships no paper doll; the order is Carbon known defect CE-501's fix (`CjsAvatarDoll.MoveMeshesFirst`).
     * @param {CjsAvatarPlan} plan The plan.
     * @param {import("./CjsAvatarPlan.js").CjsAvatarPlanSlot} slot The slot.
     * @param {CjsAvatarDoll} doll The doll.
     * @param {string[]} first The slots whose meshes draw first.
     * @returns {CjsAvatarDollSlot} The doll slot.
     */
    SetupHair(plan, slot, doll, first)
    {
        first.push(slot.name);
        return this.SetupSkinnedMesh(plan, slot, doll, first);
    }

    /**
     * A bake: each part its slot reads gives its bake layers (`CjsAvatarSources.getLayers`: the archetype its foundation's
     * bases, the eyes' own among them (`getEyeBase`), and the lashes' layer (`getLashLayer`); any other part its maps'
     * roles, colours, pattern and weight), held in the doll's slot of its part type
     * (`CjsAvatarDoll.SetSlotLayers`), one made for a part type that draws no meshes of its own; then the doll composes
     * them (`composeBake`). The outputs bind
     * to the areas that sample them afterwards (the factory's bindings). Each map is taken at the size
     * `characterTextureQuality` sets (`getTierPath`).
     *
     * Modelled on: EveSOF::SetupMesh (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:698-715)
     * One concern of the build set up from the plan's slot; the composition is the kept compositor's.
     * @param {CjsAvatarPlan} plan The plan.
     * @param {import("./CjsAvatarPlan.js").CjsAvatarPlanSlot} slot The slot.
     * @param {CjsAvatarDoll} doll The doll, its part slots built and their areas in their consumer groups.
     * @param {string[]} first The slots whose meshes draw first.
     * @returns {void}
     */
    SetupBake(plan, slot, doll, first)
    {
        const generic = plan.genericData, quality = CjsAvatarLibFactory.characterTextureQuality;
        let archetype = "";
        for (let i = 0; i < slot.reads.length; i++)
        {
            const read = slot.reads[i], partType = read.partType, part = read.part;
            if (partType.archetype) archetype = partType.name;

            const roles = [];
            for (let j = 0; j < part.roles.length; j++)
            {
                const role = part.roles[j];
                roles.push({ ...role, path: CjsAvatarLibFactory.getTierPath(role.path, role.tiers, quality) });
            }
            const mapData = {
                maps: { roles, skipped: [], projectedDecal: part.projectedDecal },
                palettes: CjsAvatarLibFactory.getPaletteData(read),
                targets: generic.targetOrder,
                coverageClears: generic.coverageClears,
                coverageClearOperation: generic.coverageClearOperation,
                coverageChannel: generic.coverageChannel,
                colorizedOperation: generic.colorizedOperation,
                colorizedPlainOperation: generic.colorizedPlainOperation,
                patternOperation: generic.patternOperation,
                foundation: partType.archetype ? CjsAvatarLibFactory.getFoundationMaps(generic, part, quality) : null
            };

            // The archetype's bases include the eyes' own maps; the lashes' layer follows them.
            if (partType.archetype)
            {
                const eye = CjsAvatarLibFactory.getSupportMaps(generic, part, quality).eye;
                mapData.foundation[generic.eyeRegion] = CjsAvatarLibFactory.getEyeBase(generic, plan.sexData, part, eye);
            }
            const layers = CjsAvatarSources.getLayers(CjsAvatarLibFactory.getPartSettings(read), partType, mapData);
            const lash = partType.archetype ? CjsAvatarLibFactory.getLashLayer(generic, part, quality) : null;
            if (lash !== null) layers.push(lash);

            // The doll requests what a slot's layers read when it takes the slot or the layers.
            if (doll.GetUpdateSlot(partType.name) !== null) doll.SetSlotLayers(partType.name, layers);
            else
            {
                const dollSlot = new CjsAvatarDollSlot();
                dollSlot.AddLayers(layers);
                doll.SetSlot(partType.name, dollSlot);
            }
        }
        CjsAvatarLibFactory.composeBake(generic, plan.sexData, doll, archetype);
    }

    /**
     * Hands the doll's bake layers to the compositor (`CjsAvatarCompositor.compose`): the archetype slot's base layers
     * first, then each slot's in the generic's `bakeOrder`, then the layers of each output whose base is a part type
     * (`CjsAvatarSources.getPartBaseLayers`), then the neutral layer of each sampled output marked `neutral` that no layer
     * draws into (`CjsAvatarSources.getNeutralLayers`); these last two go into a slot named by their output, so the doll
     * holds every layer it composes in a slot, and an output's slot whose output none draws into now is taken out. A tattoo
     * bake draws the sex's `headSkinMeshes`. The compositor composes the
     * outputs an area of the doll samples: each output a binding row names for a consumer group the doll holds an effect
     * of (`CjsAvatarDoll.consumers`).
     *
     * The old build's compose (`CjsAvatarBuildLayer.compose`), reading the plan's records.
     * @param {object} generic The plan's generic record.
     * @param {object} sexData The plan's sex record.
     * @param {CjsAvatarDoll} doll The doll, its slots holding their layers.
     * @param {string} archetype The archetype part type's name; empty for none.
     * @returns {void}
     */
    static composeBake(generic, sexData, doll, archetype)
    {
        const sampled = new Set();
        for (const row of generic.outputBindings)
        {
            const group = doll.consumers.get(row.consumer);
            if (group !== undefined && group.length > 0) sampled.add(row.output);
        }

        const bases = archetype === "" ? null : doll.GetUpdateSlot(archetype);
        const layers = bases === null ? [] : Array.from(bases.layers), parts = [];
        for (const name of generic.bakeOrder)
        {
            const slot = doll.GetUpdateSlot(name);
            if (slot === null) continue;
            for (const layer of slot.layers) layers.push(layer);
            parts.push({ name, layers: slot.layers });
        }

        // The part bases, then the neutral layers: each joins the layers and its output's slot.
        const following = new Map();
        const follow = layer =>
        {
            layers.push(layer);
            if (!following.has(layer.output)) following.set(layer.output, []);
            following.get(layer.output).push(layer);
        };
        for (const layer of CjsAvatarSources.getPartBaseLayers(generic.targetOrder, parts)) follow(layer);
        for (const layer of CjsAvatarSources.getNeutralLayers(generic.targetOrder, generic.neutralLayers, generic.neutralOperation, layers, sampled)) follow(layer);
        // An output's slot whose output no layer draws into now is taken out (an update's, as the old compose did).
        for (let i = 0; i < generic.targetOrder.length; i++)
        {
            const outputs = generic.targetOrder[i].outputs;
            for (let j = 0; j < outputs.length; j++) if (!following.has(outputs[j].name) && doll.GetUpdateSlot(outputs[j].name) !== null) doll.RemoveSlot(outputs[j].name);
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

        CjsAvatarCompositor.compose(doll, generic, layers, sexData.headSkinMeshes, sampled);
    }

    /**
     * The part's settings the sources read (`CjsAvatarSources.getColours`, `getWeight`): where the part list gives the
     * part its own colours, they are given outright (`customColors`), each specular colour the colour set's for that area,
     * else the part type's default, else the colour itself; and its weight. A part without its own colours takes its
     * colour set through the palette path (`getPaletteData`).
     *
     * @param {import("./CjsAvatarPlan.js").CjsAvatarPlanRead} read The part's read.
     * @returns {object} The settings, as an old part's (`customColors`, `color1` to `color3`, `specularColor1` to
     *   `specularColor3`, `weight`).
     */
    static getPartSettings(read)
    {
        const settings = { customColors: read.colors !== null && read.colors.length === 3, weight: read.weight };
        if (!settings.customColors) return settings;
        const defaults = read.partType.defaultColors;
        for (let i = 0; i < 3; i++)
        {
            const specular = read.colorSet !== null ? read.colorSet.specularColors[i] : null;
            settings["color" + (i + 1)] = read.colors[i];
            settings["specularColor" + (i + 1)] = specular ?? defaults[i] ?? read.colors[i];
        }
        return settings;
    }

    /**
     * What the sources read of a part's colour set and pattern, as the old catalogue's palette answer: a part without
     * its own colours (`getPartSettings`) takes its colour set as the palette, the set's colours and specular colours by
     * area, null for an area it leaves unset, so the part type's default colour stands for that area
     * (`CjsAvatarSources.getColours`); any other part, no palette. Then its pattern's texture, colours, area colours,
     * placement and rotation, or none.
     *
     * @param {import("./CjsAvatarPlan.js").CjsAvatarPlanRead} read The part's read.
     * @returns {{ palettes: object[], palette: string, colors: Array<?Float32Array>, specularColors: Array<?Float32Array>,
     *   pattern: ?object }} The palette data.
     */
    static getPaletteData(read)
    {
        const pattern = read.pattern, own = read.colors !== null && read.colors.length === 3, set = own ? null : read.colorSet;
        return {
            palettes: [], palette: set === null ? "" : set.name,
            colors: set === null ? [] : set.colors, specularColors: set === null ? [] : set.specularColors,
            pattern: pattern === null ? null : {
                map: pattern.resFilePath, colours: pattern.colors, areas: pattern.areaColors, transform: pattern.transform,
                rotation: pattern.rotation
            }
        };
    }

    /**
     * The foundation's maps by region, then channel: for each of the generic's `foundationBindings`, the archetype part's
     * map its `foundationMaps` row names for that region and channel, at the quality's size (`getMap`); a map the part
     * does not hold is left out.
     *
     * The old catalogue's foundation bindings (`CjsAvatarDataMgr._ResolveFoundation`), the builder having written the
     * fallback parts' maps into the archetype part.
     * @param {object} generic The plan's generic record.
     * @param {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibPartData} part The archetype's part.
     * @param {string} quality The map size (`characterTextureQuality`).
     * @returns {Object<string, Object<string, string>>} Each map's path, by region, then channel.
     */
    static getFoundationMaps(generic, part, quality)
    {
        const foundation = {};
        for (let i = 0; i < generic.foundationBindings.length; i++)
        {
            const region = generic.foundationBindings[i].name, channel = generic.foundationBindings[i].value;
            const row = generic.foundationMaps.find(entry => entry.name === region + "." + channel);
            const path = CjsAvatarLibFactory.getMap(part, row.value, quality);
            if (path === undefined) continue;

            if (foundation[region] === undefined) foundation[region] = {};
            foundation[region][channel] = path;
        }
        return foundation;
    }

    /**
     * The maps the foundation hands each kind of area, by parameter name, at the quality's size:
     * - `supportMaps`: the generic head's support maps of the generic's `garmentSupportMaps` channels, which a fitted
     *   part (a garment, a drape, hair) takes;
     * - `head`: a head skin mesh's, the foundation's head maps (`getFoundationMaps`) and `supportMaps`;
     * - `eye`: an eye mesh's, the support maps of the `headSupportMaps` channels with the generic's `eyeMaps` over them;
     * - `rest`: another head mesh's, those support maps and `supportMaps`;
     * - `lash`: a lash mesh's, `rest` with the generic's `lashMaps` over it, each the eyelash map of its use;
     * - `body`: a body carrier's, the foundation's body maps with the generic's `bodyMaps` over them.
     * The support maps are the archetype part's maps the generic's `foundationSupportMaps` name, the eyelash maps those
     * its `eyelashMaps` name. A map the part does not hold is left out. Each area takes no map an output binds for its
     * consumer group (the factory's area setup).
     *
     * The old build's (`CjsAvatarFactory` `supportMaps`, `CjsAvatarBuildBody.headMaps` and `setupCarrier`).
     * @param {object} generic The plan's generic record.
     * @param {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibPartData} part The archetype's part.
     * @param {string} quality The map size (`characterTextureQuality`).
     * @returns {{ supportMaps: Object<string, string>, head: Object<string, string>, eye: Object<string, string>,
     *   rest: Object<string, string>, lash: Object<string, string>, body: Object<string, string> }} Each kind's maps.
     */
    static getSupportMaps(generic, part, quality)
    {
        const map = key => CjsAvatarLibFactory.getMap(part, key, quality);
        const put = (maps, name, path) =>
        {
            if (path !== undefined) maps[name] = path;
        };
        const support = {}, supportMaps = {}, other = {};
        for (let i = 0; i < generic.foundationSupportMaps.length; i++) put(support, generic.foundationSupportMaps[i].name, map(generic.foundationSupportMaps[i].value));
        for (let i = 0; i < generic.garmentSupportMaps.length; i++) put(supportMaps, generic.garmentSupportMaps[i], support[generic.garmentSupportMaps[i]]);
        for (let i = 0; i < generic.headSupportMaps.length; i++) put(other, generic.headSupportMaps[i], support[generic.headSupportMaps[i]]);

        const foundation = CjsAvatarLibFactory.getFoundationMaps(generic, part, quality);
        const head = { ...foundation.head, ...supportMaps }, eye = { ...other }, rest = { ...other, ...supportMaps }, lash = { ...rest };
        const body = { ...foundation.body };
        for (let i = 0; i < generic.eyeMaps.length; i++) eye[generic.eyeMaps[i].name] = generic.eyeMaps[i].value;
        for (let i = 0; i < generic.lashMaps.length; i++)
        {
            const use = generic.eyelashMaps.find(entry => entry.name === generic.lashMaps[i].value);
            put(lash, generic.lashMaps[i].name, map(use.value));
        }
        for (let i = 0; i < generic.bodyMaps.length; i++) body[generic.bodyMaps[i].name] = generic.bodyMaps[i].value;
        return { supportMaps, head, eye, rest, lash, body };
    }

    /**
     * The brow carrier's maps, by parameter name, at the quality's size: the support maps a fitted part takes
     * (`getSupportMaps` `supportMaps`), then the maps of the generic's `browMaps` channels from the worn part that dresses
     * the brow carrier (its decoded roles' paths by property, `getTierPath`), where one is worn. Its areas take no map an
     * output binds for its consumer group (the factory's area setup).
     *
     * The old build's (`CjsAvatarBuildBody.browMaps`, the brow carrier's support maps `GetBrowCarrierData`).
     * @param {object} generic The plan's generic record.
     * @param {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibPartData} archetype The archetype's part.
     * @param {?import("./CjsAvatarLibDataMgr.js").CjsAvatarLibPartData} dresser The worn part whose part type dresses the
     *   brow carrier (`CjsAvatarLibDataPartType.carrier`); null for none.
     * @param {string} quality The map size (`characterTextureQuality`).
     * @returns {Object<string, string>} Each map's path, by parameter name.
     */
    static getBrowMaps(generic, archetype, dresser, quality)
    {
        const maps = { ...CjsAvatarLibFactory.getSupportMaps(generic, archetype, quality).supportMaps };
        if (dresser === null) return maps;
        for (let i = 0; i < dresser.roles.length; i++)
        {
            const role = dresser.roles[i];
            if (generic.browMaps.includes(role.property)) maps[role.property] = CjsAvatarLibFactory.getTierPath(role.path, role.tiers, quality);
        }
        return maps;
    }

    /**
     * The eye meshes' own maps by channel, for each channel of the generic's `eyeRegion` outputs: the base of the
     * composed eyes. Each is the map an eye mesh is handed for the channel (`getSupportMaps` `eye`), else the one the
     * first eye mesh of the archetype part's model (the first of the sex's `headEyeMeshes`) authors. Empty where the
     * model has no such mesh with an area effect.
     *
     * The old build's (`CjsAvatarBuildBody.eyeMaps`), reading the library's model, not a built copy.
     * @param {object} generic The plan's generic record.
     * @param {object} sexData The plan's sex record.
     * @param {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibPartData} part The archetype's part.
     * @param {Object<string, string>} eye The maps an eye mesh is handed (`getSupportMaps`).
     * @returns {Object<string, string>} Each map's path, by channel.
     */
    static getEyeBase(generic, sexData, part, eye)
    {
        const own = {};
        let effect = null;
        const meshes = part.model === null ? [] : part.model.meshes;
        for (let i = 0; i < meshes.length && effect === null; i++)
        {
            if (!sexData.headEyeMeshes.includes(meshes[i].name)) continue;
            const areas = meshes[i].GetAllAreas();
            for (let j = 0; j < areas.length && effect === null; j++) effect = areas[j].effect;
        }
        if (effect === null) return own;

        for (let i = 0; i < generic.targetOrder.length; i++)
        {
            const outputs = generic.targetOrder[i].outputs;
            for (let j = 0; j < outputs.length; j++)
            {
                const output = outputs[j];
                if (output.region === generic.eyeRegion) own[output.channel] = eye[output.channel] ?? effect.GetResourceByName(output.channel).resourcePath;
            }
        }
        return own;
    }

    /**
     * The lashes' layer: the eyelash detail colourised through its zone map in the generic's `eyelashColors` (for the
     * areas `eyelashNumColorAreas` counts, null for the rest), the first layer of the generic's `eyelashOutput`, drawn
     * with its `baseOperation` (`CjsAvatarSources.getOutputLayer`); null where the archetype part holds no eyelash detail.
     *
     * The old build's (`CjsAvatarBuildBody.lashLayer`, the colours `CjsAvatarDataMgr.GetEyelashColorData`'s fallback: the
     * shipped eyelash folders take no palette).
     * @param {object} generic The plan's generic record.
     * @param {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibPartData} part The archetype's part.
     * @param {string} quality The map size (`characterTextureQuality`).
     * @returns {?import("../compose/CjsAvatarSources.js").CjsAvatarLayer} The layer, or null.
     */
    static getLashLayer(generic, part, quality)
    {
        const map = use => CjsAvatarLibFactory.getMap(part, generic.eyelashMaps.find(entry => entry.name === use).value, quality);
        const detail = map("detail");
        if (detail === undefined) return null;

        const colours = [ null, null, null ];
        for (let i = 0; i < generic.eyelashNumColorAreas; i++) colours[i] = Float32Array.from(generic.eyelashColors[i]);
        return CjsAvatarSources.getOutputLayer(generic.targetOrder, generic.eyelashOutput, { texture: detail, zone: map("zones") }, colours);
    }

    /**
     * One of a part's maps at a quality (`getTierPath`), or undefined where it holds no map of that key.
     *
     * @param {import("./CjsAvatarLibDataMgr.js").CjsAvatarLibPartData} part The part.
     * @param {string} key The map's key (`CjsAvatarLibDataMap.name`).
     * @param {string} quality The map size (`characterTextureQuality`).
     * @returns {string|undefined} The file to load.
     */
    static getMap(part, key, quality)
    {
        const path = part.maps.get(key);
        return path === undefined ? undefined : CjsAvatarLibFactory.getTierPath(path, part.mapTiers.get(key), quality);
    }

    /**
     * A map's file at a quality: the first of the sizes it ships at, in the order the quality's own, each smaller, then
     * each larger; the base file (2k) always ships.
     *
     * The old catalogue's tier order (`CjsCharacterTextureRoles.tierOrder`).
     * @param {string} path The map's base file.
     * @param {string[]} tiers The other sizes it ships at (`CjsAvatarLibDataMap.tiers`).
     * @param {string} quality The size wanted, a `TEXTURE_TIERS` quality.
     * @returns {string} The file to load.
     * @throws {Error} For a quality that is not one of `TEXTURE_TIERS`'.
     */
    static getTierPath(path, tiers, quality)
    {
        const order = CjsAvatarLibFactory.TEXTURE_TIERS;
        let index = -1;
        for (let i = 0; i < order.length; i++) if (order[i][0] === quality) index = i;
        if (index === -1) throw new Error("Unknown character texture quality " + quality);

        let suffix = null;
        for (let i = index; i < order.length && suffix === null; i++) if (order[i][1] === "" || tiers.includes(order[i][1])) suffix = order[i][1];
        for (let i = index - 1; i >= 0 && suffix === null; i--) if (order[i][1] === "" || tiers.includes(order[i][1])) suffix = order[i][1];

        const dot = path.lastIndexOf(".");
        return path.slice(0, dot) + suffix + path.slice(dot);
    }

    /**
     * The morph: each Granny file the doll's meshes draw is baked with the archetype's strength on its morph target and
     * the sex's default morphs, the slot's fitting weights over them and the archetype's sculpt over both, the generic's
     * morph and weight corrections applied (`CjsAvatarLibMorph.setup`). It runs after every part slot, as the plan sets
     * the morph slot last.
     *
     * Modelled on: EveSOF::SetupMesh (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:698-715)
     * One concern of the build set up from the plan's slot; the bake is the morph helper's.
     * @param {CjsAvatarPlan} plan The plan.
     * @param {import("./CjsAvatarPlan.js").CjsAvatarPlanSlot} slot The slot.
     * @param {CjsAvatarDoll} doll The doll, every part slot's meshes in its model.
     * @param {string[]} first The slots whose meshes draw first.
     * @returns {void}
     */
    SetupMorph(plan, slot, doll, first)
    {
        CjsAvatarLibMorph.setup(plan, slot, doll);
    }

    /**
     * Binds the composed outputs to the built areas that sample them, by the generic's binding table
     * (`outputBindings`): each row's output to its parameter on every effect of its consumer group
     * (`TriTextureParameter::SetResource`, `TriTextureParameter.cpp:247-269`), the texture parameter added where the
     * effect authors none (`Tr2Effect::SetResourceTexture2D`, `Tr2Effect.cpp:2287-2298`). Then every other texture a
     * consumer samples through one of the generic's `materialMaps` is handed to the doll to be sampled as full colour
     * (`CjsAvatarDoll.SetMaterialExpansion`). A plan with no bake composes nothing, so its areas keep their own maps.
     *
     * Ours: the consumer groups and the binding table are data, as `CjsAvatarBuildLayer.bind` bound them.
     * @adapted the outputs bind when the doll is built, before they are first composed, so an area samples its output's
     *   cleared target until the output composes.
     * @param {CjsAvatarPlan} plan The plan: the generic it was set up against.
     * @param {CjsAvatarDoll} doll The doll, its slots built and composed, its areas in their consumer groups.
     * @returns {void}
     */
    SetupBindings(plan, doll)
    {
        const generic = plan.genericData, bound = new Set();
        for (let i = 0; i < generic.outputBindings.length; i++)
        {
            const row = generic.outputBindings[i], effects = doll.consumers.get(row.consumer), texture = doll.GetTarget(row.output);
            if (effects === undefined || texture === null) continue;

            for (let j = 0; j < effects.length; j++)
            {
                // An area that authors no slot of the name gets one, as Carbon's SetResourceTexture2D adds the texture
                // parameter an effect lacks (Tr2Effect.cpp:2287-2298); a resource of the name that is no texture stays.
                const effect = effects[j];
                if (effect.GetResourceByName(row.parameter) === null) effect.SetResourceTexture2D(row.parameter);
                const parameter = BeClasses.DynamicCast(effect.GetResourceByName(row.parameter), TriTextureParameter);
                if (parameter === null) continue;
                parameter.SetResource(texture);
                bound.add(parameter);
            }
        }

        for (const effects of doll.consumers.values())
        {
            for (let i = 0; i < effects.length; i++)
            {
                for (let j = 0; j < generic.materialMaps.length; j++)
                {
                    const parameter = BeClasses.DynamicCast(effects[i].GetResourceByName(generic.materialMaps[j]), TriTextureParameter);
                    if (parameter !== null && !bound.has(parameter) && parameter.resourcePath !== "") doll.SetMaterialExpansion(parameter.resourcePath, parameter, generic);
                }
            }
        }
    }

    /**
     * The sole: the lift and pitch of a worn part that authors them, applied to the sex's sole bones (`CjsAvatar`
     * applies them to the pose).
     *
     * @param {CjsAvatarPlan} plan The plan.
     * @param {CjsAvatarDoll} doll The doll.
     * @returns {void}
     */
    SetupSole(plan, doll)
    {
        doll.soleBones = plan.sexData.soleBones.slice();
        for (const slot of plan.slots.values())
        {
            const part = slot.part;
            if (part === null || (part.soleLift === 0 && part.solePitch === 0)) continue;
            doll.soleLift = part.soleLift;
            doll.solePitch = part.solePitch;
        }
    }

    /**
     * The animation: an updater on the sex's skeleton, and the pose modifier the avatar's producers chain on. The
     * animation layers and graphs follow from the sex's movement file, later in the first slice.
     *
     * Modelled on: EveSOF::BuildChild (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:403-405)
     * @param {CjsAvatarPlan} plan The plan.
     * @param {CjsAvatar} avatar The avatar, before it shows a doll, so the doll is posed by it.
     * @returns {void}
     */
    SetupAnimation(plan, avatar)
    {
        const updater = new Tr2GrannyAnimation();
        updater.resPath = plan.sexData.skeletonResFilePath;
        avatar.animationUpdater = updater;
        avatar.poseModifier = new CjsAvatarPoseModifier();
    }

    /**
     * Writes the part data's uniform scale into the avatar's transform, through `Tr2IntSkinnedObject::SetScaling`
     * (`Tr2IntSkinnedObject.cpp:431-445`), which keeps its rotation and translation. It builds nothing.
     *
     * Modelled on: EveModularObjectModifier::SetTransform (trinity/trinity/Eve/SpaceObject/Children/EveModularObjectModifier.cpp:180)
     * @param {CjsAvatar} avatar The avatar.
     * @param {number} scale The scale.
     * @returns {void}
     */
    SetupScale(avatar, scale)
    {
        avatar.SetScaling(vec3.set(CjsAvatarLibFactory.scratch.vec3_0, scale, scale, scale));
    }

}
