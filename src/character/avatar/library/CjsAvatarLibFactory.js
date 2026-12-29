import { blue } from "#blue";
import { vec3 } from "#math/vec3";
import * as CcpLog from "#logging";
import { Tr2GrannyAnimation } from "../../../trinity/core/animation/Tr2GrannyAnimation.js";
import { Tr2SkinnedModel } from "../../trinity/trinityCore/Tr2SkinnedModel.js";
import { CjsAvatar } from "../CjsAvatar.js";
import { CjsAvatarDoll } from "../CjsAvatarDoll.js";
import { CjsAvatarDollSlot } from "../CjsAvatarDollSlot.js";
import { CjsAvatarPoseModifier } from "../animation/CjsAvatarPoseModifier.js";
import { CjsAvatarLibDataMgr } from "./CjsAvatarLibDataMgr.js";
import { CjsAvatarPlan } from "./CjsAvatarPlan.js";

/**
 * Builds avatars from part data, as the SOF builds a space object from a DNA: it resolves the part data into a plan
 * (`CreatePlan`), creates the avatar, its doll and the model the doll draws, runs one Setup per slot by the slot's
 * build kind, and poses the avatar. Synchronous: everything a build reads is library data the async door installed in
 * `dataMgr` first; the geometry and textures the built meshes name arrive through resMan and are asked for each frame
 * (`IsGood`).
 *
 * The Setups read the plan only. A part type whose build kind is empty draws nothing of its own (it is only baked).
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
        [CjsAvatarPlan.BAKE]: "SetupBake"
    };

    /** Scratch for a scale write. */
    static scratch = { vec3_0: vec3.create() };

    /** The installed library the plans read. */
    dataMgr = new CjsAvatarLibDataMgr();

    /**
     * Resolves part data into a plan against the installed library.
     *
     * Modelled on: EveSOF::CreateDna (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:576-589)
     * @param {import("./CjsAvatarPartData.js").CjsAvatarPartData} partData The part data.
     * @returns {CjsAvatarPlan|null} The plan, or null when it is not valid.
     */
    CreatePlan(partData)
    {
        const plan = new CjsAvatarPlan();
        plan.Setup(partData, this.dataMgr);
        return plan.IsValid() ? plan : null;
    }

    /**
     * Builds an avatar from part data.
     *
     * Modelled on: EveSOF::BuildFromDNA (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:179-310)
     * @param {import("./CjsAvatarPartData.js").CjsAvatarPartData} partData The part data.
     * @returns {CjsAvatar|null} The avatar, or null when the part data does not resolve.
     */
    BuildFromPartData(partData)
    {
        const plan = this.CreatePlan(partData);
        if (plan === null) return null;

        const avatar = this.BuildFromPlan(plan);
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

        const first = [];
        for (const slot of plan.slots.values())
        {
            if (slot.buildKind === "") continue;
            this[CjsAvatarLibFactory.SETUP[slot.buildKind]](plan, slot, doll, first);
        }
        doll.MoveMeshesFirst(first);
        this.SetupSole(plan, doll);

        const avatar = new CjsAvatar();
        this.SetupAnimation(plan, avatar);
        avatar.SetFrontDoll(doll);
        return avatar;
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
        doll.AddMeshes(dollSlot, meshes);
        doll.SetSlot(slot.name, dollSlot);
        return dollSlot;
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
     * A bake: composes the parts its slot reads into its outputs and binds them.
     *
     * @notImplemented the bake Setup is step 5d (character-library-build.md, § First slice: step states)
     * @param {CjsAvatarPlan} plan The plan.
     * @param {import("./CjsAvatarPlan.js").CjsAvatarPlanSlot} slot The slot.
     * @param {CjsAvatarDoll} doll The doll.
     * @param {string[]} first The slots whose meshes draw first.
     * @returns {void}
     */
    SetupBake(plan, slot, doll, first)
    {
        CcpLog.CCP_LOGWARN("Character library: bake %s is not built yet", slot.name);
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
