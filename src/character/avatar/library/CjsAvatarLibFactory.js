import { blue } from "#blue";
import { vec3 } from "#math/vec3";
import * as CcpLog from "#logging";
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
        [CjsAvatarPlan.BAKE]: "SetupBake",
        [CjsAvatarPlan.MORPH]: "SetupMorph"
    };

    /**
     * The consumer groups the archetype's head meshes join, by the sex's mesh lists they are chosen by (skin, eyes,
     * lashes) and the head's other meshes; the binding table's rows name these groups (`outputBindings`).
     */
    static HEAD_CONSUMERS = { skin: "headSkinMeshes", eyes: "headEyeMeshes", lashes: "headLashMeshes", head: "headMeshes" };

    /** `TriBatchType` names by value, as the generic's area shader rules name batches. */
    static batchNames = Object.fromEntries(Object.entries(TriBatchType).map(entry => [ entry[1], entry[0] ]));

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
        this.SetupShaders(plan, slot, meshes, doll);

        const dollSlot = new CjsAvatarDollSlot();
        doll.AddMeshes(dollSlot, meshes);
        doll.SetSlot(slot.name, dollSlot);
        return dollSlot;
    }

    /**
     * Sets up the areas of a slot's copied meshes: each area's effect takes the generic's area shader data for its
     * shader (`getAreaValues`, `setupEffect`), an area its part type's batch rows pick is drawn in their batch type
     * (`getDrawBatchType`; hair's row draws its `^hairshader_` areas transparent), and each effect joins the consumer
     * group the binding table binds composed outputs to (`getConsumer`, `CjsAvatarDoll.AddConsumers`); an area its part
     * type routes to no group is not drawn.
     *
     * Modelled on: EveSOF::SetupShaders (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:2364-2389)
     * Carbon fills each batch's areas with new effects from the hull's data (`FillMeshAreaVector`, EveSOF.cpp:816-883);
     * a part's areas come authored in its model, so each copied area's effect is set up in place.
     * @param {CjsAvatarPlan} plan The plan: the generic it was set up against.
     * @param {import("./CjsAvatarPlan.js").CjsAvatarPlanSlot} slot The slot.
     * @param {import("../../../trinity/core/mesh/Tr2Mesh.js").Tr2Mesh[]} meshes Its copied meshes.
     * @param {CjsAvatarDoll} doll The doll, whose consumer groups the areas' effects join.
     * @returns {void}
     */
    SetupShaders(plan, slot, meshes, doll)
    {
        const generic = plan.genericData, partType = slot.reads[0].partType, moves = [], consumers = new Map();
        for (let i = 0; i < meshes.length; i++)
        {
            const mesh = meshes[i];
            for (let batchType = 0; batchType < TriBatchType.TRIBATCHTYPE_COUNT_OF_BATCH_TYPES; batchType++)
            {
                const areas = mesh.GetAreas(batchType);
                if (areas === undefined) continue;

                for (let j = 0; j < areas.length; j++)
                {
                    const area = areas[j];
                    if (area.effect === null) continue;

                    const values = CjsAvatarLibFactory.getAreaValues(generic, area.effect, partType.name, batchType);
                    if (values !== null) CjsAvatarLibFactory.setupEffect(area.effect, values);

                    const drawBatchType = CjsAvatarLibFactory.getDrawBatchType(partType.areaBatches, area.effect.name, batchType);
                    if (drawBatchType !== batchType) moves.push({ mesh, area, batchType, drawBatchType });

                    const consumer = CjsAvatarLibFactory.getConsumer(plan.sexData, partType, mesh.name, values === null ? null : values.region, drawBatchType);
                    if (consumer === null) area.display = false;
                    else if (consumer !== "")
                    {
                        if (!consumers.has(consumer)) consumers.set(consumer, []);
                        consumers.get(consumer).push(area.effect);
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
        if (consumers.size > 0) doll.AddConsumers(consumers);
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
     * Sets an area effect's textures and Vector4 parameters, adding each it does not author.
     *
     * @adapted a parameter is a dynamic Vector4 that replaces the authored one: Carbon adds a constant parameter
     *   (`AddParameterVector4`, Tr2Effect.cpp:484-497) beside an authored dynamic one, and a paper doll area's `.black`
     *   authors its `TransformUV0`, which must take the area's placement.
     * @param {import("../../../trinity/shader/Tr2Effect.js").Tr2Effect} effect The effect.
     * @param {{ textures: Object<string, string>, parameters: Object<string, number[]> }} values What to set.
     * @returns {void}
     * @throws {TypeError} For a texture or parameter the effect authors as another type.
     */
    static setupEffect(effect, values)
    {
        const resources = effect.resources, parameters = effect.parameters;
        effect.StartUpdate();
        for (const name in values.textures)
        {
            const existing = resources.find(parameter => parameter.name === name);
            let parameter = existing === undefined ? null : BeClasses.DynamicCast(existing, TriTextureParameter);
            if (existing !== undefined && parameter === null) throw new TypeError("Character area texture is not a TriTextureParameter: " + name);
            if (parameter === null)
            {
                parameter = new TriTextureParameter();
                parameter.name = name;
                resources.Append(parameter);
            }
            parameter.resourcePath = values.textures[name];
        }
        for (const name in values.parameters)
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
            parameter.value.set(values.parameters[name]);
        }
        effect.EndUpdate();
    }

    /**
     * The atlas region an authored texture placement (u0, v0, u1, v1) lies in, within the generic's tolerance, and the
     * placement relative to it; the whole texture is the `identity` region.
     *
     * Ours: the character shaders sample one atlas per region (non-carbon-extensions, Character area shader rules).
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
     * The morph: the fitting weights its slot holds, the sex's default morphs and the generic's morph rows, on the
     * archetype's meshes.
     *
     * @notImplemented the morph Setup is step 5d (character-library-build.md, § First slice: step states)
     * @param {CjsAvatarPlan} plan The plan.
     * @param {import("./CjsAvatarPlan.js").CjsAvatarPlanSlot} slot The slot.
     * @param {CjsAvatarDoll} doll The doll.
     * @param {string[]} first The slots whose meshes draw first.
     * @returns {void}
     */
    SetupMorph(plan, slot, doll, first)
    {
        CcpLog.CCP_LOGWARN("Character library: the morph is not built yet");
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
