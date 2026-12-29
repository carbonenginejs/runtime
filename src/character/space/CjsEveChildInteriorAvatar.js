import { meta, type } from "#schema";
import { BlueList, BlueClasses } from "#blue";
import { BLUELISTEVENT } from "#consts/blue";
import { BeClasses } from "#exposure/registry";
import { IListNotify } from "#exposure/interfaces/IListNotify";
import { INotify } from "#exposure/interfaces/INotify";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { IsMatch } from "#blue";
import { mat4 } from "#math/mat4";
import { sph3 } from "#math/sph3";
import { vec3 } from "#math/vec3";
import { TriBatchType } from "#consts/graphics";
import { Tr2PickType } from "#consts/graphics/tr2PickType";
import { box3 } from "#math/box3";
import { ITr2Renderable } from "../../trinity/core/ITr2Renderable.js";
import { EveSpaceObjectChild } from "../../trinity/eve/child/EveSpaceObjectChild.js";
import { ITr2Pickable } from "../../trinity/core/ITr2Pickable.js";
import { IEveShadowCaster } from "../../trinity/eve/IEveShadowCaster.js";
import { EveEntity } from "../../trinity/eve/EveEntity.js";
import { EveComponentType, EntityComponents } from "../../trinity/eve/EntityComponents.js";
import { Tr2RenderReason } from "../../trinity/generated/trinityCore/enums.js";
import { EveSpaceObject2 } from "../../trinity/eve/spaceObject/EveSpaceObject2.js";
import { Tr2Renderer } from "../../trinity/core/Tr2Renderer.js";
import { trinity } from "../../trinity/CjsTrinity.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../trinity/core/context/Tr2RenderContext.js";
import { CreateLodAllocations } from "../../trinity/core/mesh/TriGeometryResAllocations.js";
import { TriRenderBatchAccumulator } from "../../trinity/core/batch/TriRenderBatch/TriRenderBatchAccumulator.js";
import { Tr2RenderBatch } from "../../trinity/core/batch/TriRenderBatch/Tr2RenderBatch.js";
import { TR2_MAX_BONES_PER_MESHAREA } from "../trinity/trinityCore/Tr2PerObjectDataSkinned.js";
import { CjsSpaceInteriorPerAreaData } from "./CjsSpaceInteriorPerAreaData.js";
import { CjsSpaceInteriorPerObjectData } from "./CjsSpaceInteriorPerObjectData.js";
import { Tr2IntSkinnedObject } from "../trinity/interior/Tr2IntSkinnedObject.js";
import { Tr2SkinnedObject } from "../trinity/trinityCore/Tr2SkinnedObject.js";
import { Tr2ClothingActor } from "../trinity/trinityCore/Tr2ClothingActor.js";
import { EveChildUpdateParams } from "../../trinity/eve/EveChildUpdateParams.js";
import { CjsEveChildInteriorMesh } from "./CjsEveChildInteriorMesh.js";

/** The technique the space depth pass draws (EveSpaceScene's depth pass renders its lists with "Depth"). */
const DEPTH_TECHNIQUE = "Depth";

/** The technique the sun cascades draw their casters with. */
const SHADOW_TECHNIQUE = "Shadow";

/** What a transparent area's effect needs to go into the depth list. */
const DEPTH_TECHNIQUES = [DEPTH_TECHNIQUE];

/** What a transparent area's effect needs to cast into a cascade. */
const SHADOW_TECHNIQUES = [DEPTH_TECHNIQUE, SHADOW_TECHNIQUE];

/**
 * An interior's character: an Eve child of `CjsSpaceInterior` that holds one avatar, its `dynamic`. A host adds a character
 * by making one with its avatar as `dynamic` and adding it to the interior's effect children (`AddToEffectChildrenList`);
 * the interior then enters the avatar in its scene and hands the child its inputs: its lighting settings, its ambient
 * and SH, and whether it casts (`castShadow`). The interior updates it with its child parameters, has it cull itself (`UpdateVisibility`) and collects it (`GetRenderables`),
 * as `EveSpaceObject2` does its effect children (EveSpaceObject2.cpp:582-601), and which it hands the space scene as
 * `EveSwarm` hands one `EveSwarmRenderable` per member rather than the members (EveSwarm.cpp:916-926, :1000-1014).
 * The avatar, doll and slot are untouched: the child reads the dynamic's model, pose and skinning transform, and draws
 * them with per-object data of its own.
 *
 * That data is the space pair the V5 character entries read (`CjsSpaceInteriorPerObjectData`, one per area
 * `CjsSpaceInteriorPerAreaData`): the world transform is the holder's world times the dynamic's skinning transform,
 * and last frame's pose rides with this frame's for the velocity map. The holder advances it once per update
 * (`UpdateSyncronous`), so every pass of a frame draws the same pair of poses, and hands it the SH lighting it received
 * (`SetShaderData`). Its batches reverse their winding while that world transform is mirrored. It walks the model's
 * areas itself, as `Tr2IntSkinnedObject::GetBatches` does with its own per-area data (Tr2IntSkinnedObject.cpp:195-313),
 * and gathers the dynamic's simulated garments (`clothMeshes`) as that method gathers them (`_CommitCloth`).
 *
 * It does two more things the dynamic does not do itself:
 * - Each character's transparent batches are committed in the reverse of the order of its areas, the legacy Incarna
 *   order `Tr2InteriorScene::RenderFullForward` restores (Tr2InteriorScene.cpp:609-632). There the scene reverses
 *   each run of equal-depth alpha batches in its accumulator; one character's transparent batches all share one depth
 *   (`Tr2IntSkinnedObject::GetBatches` computes it per object), so the run is that character's list, and the
 *   holder's renderable reverses it here.
 * - Ours (`_CommitDepthTechniqueTransparents`): the depth list also takes the transparent areas whose effect has a
 *   Depth technique, so hair's solid pixels write depth in space, where Carbon's interior writes it in its colour pass.
 *
 * It casts into the sun cascades as `EveSwarmRenderable` does: an `IEveShadowCaster` and an `EveEntity` whose
 * `RegisterComponents` registers it as a shadow caster, registered by its holder (EveSwarm.cpp:242-313, :914-924).
 *
 * Ours: Carbon has no interior in space.
 *
 * Modelled on: EveSpaceObjectChild (trinity/trinity/Eve/SpaceObject/Children/EveSpaceObjectChild.h:60-410)
 * Modelled on: EveSwarmRenderable (trinity/trinity/Eve/SpaceObject/EveSwarm.h:19-95)
 * Modelled on: Tr2IntSkinnedObject::GetBatches (trinity/trinity/Interior/Tr2IntSkinnedObject.cpp:195-313)
 */
@meta.define({
  name: "CjsEveChildInteriorAvatar",
  inherit: [ EveSpaceObjectChild, ITr2Renderable, ITr2Pickable, IEveShadowCaster, EveEntity, IListNotify, INotify, IInitialize ],
  interfaces: [ ITr2Renderable, ITr2Pickable, IEveShadowCaster, EveEntity, IListNotify, INotify, IInitialize ],
  chainTo: EveSpaceObjectChild,
  members: [
    [ meta.ATTR, "dynamic", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "display", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
    [ meta.ATTR, "castShadow", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR_CHOOSER, "reflectionMode", meta.READWRITE | meta.PERSIST | meta.NOTIFY | meta.ENUM, "trinity.EntityComponents.ReflectionMode" ],
    [ meta.ATTR, "objects", meta.READ | meta.PERSIST ]
  ]
})
export class CjsEveChildInteriorAvatar extends EveSpaceObjectChild
{

  /** `EveEntity::m_registry`, runtime-only. */
  registry = null;

  /** `EveEntity::m_componentIndexLookup`, runtime-only. */
  _componentIndexLookup = new Map();

  /** `EveEntity::m_indexInRegistry`, runtime-only. */
  indexInRegistry = -1;

  /** This frame's world sphere: the dynamic's box under the holder's transform; a radius of 0 when it has none. */
  _worldBoundingSphere = sph3.create();

  /** The dynamic it draws, as `EveSwarmRenderable::m_mesh` is the mesh it draws (EveSwarm.h:78). */
  @type.object.ref("ITr2InteriorDynamic")
  dynamic = null;

  /**
   * Whether it casts into the sun cascades and local shadows: its interior's `castShadow`, handed when it is added and
   * when that changes, as `EveSwarm` registers its renderables while its own is on (EveSwarm.cpp:1000-1014).
   */
  @type.boolean
  castShadow = true;

  /**
   * At which reflection settings it draws in the scene's reflection probe, as `EveChildMesh`'s reflectionMode
   * (EveChildMesh_Blue.cpp:67; `EntityComponents::ReflectionMode`, Eve/EveEntity.h:9-15): Carbon's default,
   * `REFLECT_NEVER`, keeps it out.
   */
  @type.int32
  @type.enum("trinity.EntityComponents.ReflectionMode")
  reflectionMode = 3;

  /**
   * Whether it shows: hidden, it and its children are not culled, collected or registered, as Carbon's children each
   * declare `display` (EveChildMesh_Blue.cpp:27, EveChildContainer_Blue.cpp:51).
   */
  @type.boolean
  display = true;

  /**
   * Its children, such as an animated attachment (`CjsEveChildInteriorMesh`): each is updated with its dynamic's
   * skinning palette as its bones and its world transform, so a transform modifier carries it on one of the dynamic's
   * bones, as `EveSpaceObject2` hands its effect children its updater's bones (EveSpaceObject2.cpp:594).
   */
  @type.list("EveSpaceObjectChild")
  objects = new BlueList();

  /** The parameters its children were last updated with. */
  _childParams = new EveChildUpdateParams();

  /** The space per-object data every pass of a frame draws with, as `EveSwarmRenderable` keeps its own (EveSwarm.h:85-86). */
  _perObjectData = new CjsSpaceInteriorPerObjectData();

  /** Whether its dynamic's box was in the frustum at its last `UpdateVisibility`. */
  _isVisible = false;

  /** Whether this frame's world transform is mirrored, so its batches reverse their winding, as `EveChildMesh::m_reverseWinding`. */
  _reverseWinding = false;

  /** Each drawn area's data, by area, kept from frame to frame (`_CommitAreas`). */
  _areaData = new WeakMap();

  /**
   * Binds its holder, its owner, and the dynamic it draws; nulls unbind them. Its next update starts both frames of the
   * pose afresh. Modelled on: EveSwarmRenderable::InitializeRenderable (EveSwarm.cpp:109-113).
   *
   * @param {CjsSpaceInterior|null} owner The holder.
   * @param {ITr2InteriorDynamic|null} dynamic The dynamic.
   * @returns {void}
   */
  InitializeRenderable(owner, dynamic)
  {
    this._owner = owner;
    this.dynamic = dynamic;
    this._perObjectData.ResetPose();
    // Its children take the same owner, as a container hands its own on (EveChildContainer.cpp:1111-1121).
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++) objects[i].SetOwner(owner);
  }

  /**
   * Advances the per-object data one frame, after the holder has updated the dynamic: the dynamic's current skinning
   * transform and palette under the holder's world transform, its parameters' local-to-world transform. A mirrored world
   * transform reverses the winding, as `EveChildMesh::UpdateSyncronous` sets `m_reverseWinding = IsMirrored(
   * m_worldTransform )` (EveChildMesh.cpp:990; IsMirrored, Utilities/MatrixUtils.cpp:28-31: a negative determinant).
   *
   * @param {object} updateContext The frame's EveUpdateContext.
   * @param {EveChildUpdateParams} params Its holder's child parameters.
   * @returns {void}
   */
  UpdateSyncronous(updateContext, params)
  {
    const dynamic = this.dynamic, parentTransform = params.localToWorldTransform;
    this._perObjectData.Update(parentTransform, dynamic.GetSkinningTransform(), dynamic.GetSkinningMatrices());
    this._reverseWinding = mat4.determinant(this._perObjectData.worldTransform) < 0;

    // The sphere the shadow test takes: the dynamic's box, in the holder's space, under the holder's transform.
    const { vec3_0, vec3_1 } = CjsEveChildInteriorAvatar.scratch, sphere = this._worldBoundingSphere;
    if (dynamic.GetWorldBoundingBox(vec3_0, vec3_1))
    {
      sph3.fromBounds(sphere, vec3_0, vec3_1);
      sph3.transformMat4(sphere, sphere, parentTransform);
    }
    else sphere[3] = 0;

    // Its children's parameters: the dynamic's palette as their bones and its world transform as theirs, as
    // EveSpaceObject2 hands its effect children its updater's bones (EveSpaceObject2.cpp:580-601).
    const objects = this.objects;
    if (objects.length === 0) return;
    const childParams = this._childParams.Copy(params);
    childParams.bones = dynamic.GetSkinningMatrices();
    childParams.boneCount = dynamic.skinningMatrixCount;
    mat4.copy(childParams.localToWorldTransform, this._perObjectData.worldTransform);
    for (let i = 0; i < objects.length; i++) objects[i].UpdateSyncronous(updateContext, childParams);
  }

  /**
   * Updates its children with the parameters its synchronous update gave them, as `EveSpaceObject2` updates its effect
   * children (EveSpaceObject2.cpp:719-735).
   *
   * @param {object} updateContext The frame's EveUpdateContext.
   * @param {EveChildUpdateParams} _params Its holder's child parameters; its children take their own.
   * @returns {void}
   */
  UpdateAsyncronous(updateContext, _params)
  {
    const childParams = this._childParams, objects = this.objects;
    for (let i = 0; i < objects.length; i++) objects[i].UpdateAsyncronous(updateContext, childParams);
  }

  /**
   * Whether its dynamic's box, under its holder's transform, is in the frustum, as `CjsSpaceInterior` culled each
   * character before its characters were children. Modelled on: EveSpaceObjectChild::UpdateVisibility
   * (EveSpaceObjectChild.h:91-99), which a child overrides to cull itself before `GetRenderables`.
   *
   * @param {object} updateContext The frame's EveUpdateContext.
   * @param {mat4} parentTransform Its holder's world transform.
   * @param {number} [_parentLod] Its holder's level of detail.
   * @returns {void}
   */
  UpdateVisibility(updateContext, parentTransform, _parentLod)
  {
    this._isVisible = false;
    if (!this.display) return;

    const objects = this.objects;
    for (let i = 0; i < objects.length; i++) objects[i].UpdateVisibility(updateContext, this._perObjectData.worldTransform, _parentLod);

    const { box3_0, vec3_0, vec3_1 } = CjsEveChildInteriorAvatar.scratch;
    this._isVisible = false;
    if (!this.dynamic.GetWorldBoundingBox(vec3_0, vec3_1)) return;
    box3.fromBounds(box3_0, vec3_0, vec3_1);
    box3.transformMat4(box3_0, box3_0, parentTransform);
    this._isVisible = updateContext.GetFrustum().IsBoxVisible(box3_0);
  }

  /**
   * Carbon ITr2Renderable::IsVisible's default, inherited unchanged: true.
   *
   * @param {EveUpdateContext} updateContext The frame's update context.
   * @returns {boolean}
   * @delegates ITr2Renderable#IsVisible
   */
  IsVisible(updateContext)
  {
    return ITr2Renderable.prototype.IsVisible.call(this, updateContext);
  }

  /**
   * Itself, while it is visible. Modelled on: EveSpaceObjectChild::GetRenderables (EveSpaceObjectChild.h:101-106).
   *
   * @param {ITr2Renderable[]} renderables Receives it.
   * @returns {void}
   */
  GetRenderables(renderables)
  {
    if (!this.display) return;
    if (this._isVisible) renderables.push(this);
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++) objects[i].GetRenderables(renderables);
  }

  /**
   * Takes the SH lighting its holder received into the per-object pixel block. Modelled on:
   * EveSwarmRenderable::SetShaderData (EveSwarm.cpp:135-152), which copies the holder's SH coefficients among its pixel data.
   *
   * @param {Float32Array} shLighting The holder's seven SH coefficients.
   * @returns {void}
   */
  SetShaderData(shLighting)
  {
    this._perObjectData.shLighting.set(shLighting);
    this._HandOnShaderData();
  }

  /**
   * Hands its SH lighting to its interior meshes, which draw beside it with the same inputs, as a parent decides what
   * its children get (EveSpaceObject2.cpp:580-601).
   * @returns {void}
   */
  _HandOnShaderData()
  {
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const mesh = BeClasses.DynamicCast(objects[i], CjsEveChildInteriorMesh);
      if (mesh !== null) mesh.SetShaderData(this._perObjectData.shLighting);
    }
  }

  /**
   * Takes its holder's character lighting settings into the per-object pixel block, where the V5 entries read them
   * (`CharacterObjectDataPS.LightingSettings`). Its holder hands them when it adds the character and when they change;
   * the block outlives a rebuild of the character, so they stay. Ours.
   *
   * @param {Float32Array} lighting The settings' sixteen registers, 64 floats.
   * @returns {void}
   */
  SetCharacterLighting(lighting)
  {
    this._perObjectData.characterLighting.set(lighting);
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const mesh = BeClasses.DynamicCast(objects[i], CjsEveChildInteriorMesh);
      if (mesh !== null) mesh.SetCharacterLighting(lighting);
    }
  }

  /**
   * Takes its holder's ambient, linear, into the per-object pixel block, where the V5 entries read it in place of the
   * space scene's. Modelled on: EveSwarmRenderable::SetShaderData (EveSwarm.cpp:135-152), which copies the holder's pixel
   * data.
   *
   * @param {vec4} ambientColor The holder's ambient.
   * @returns {void}
   */
  SetAmbientColor(ambientColor)
  {
    this._perObjectData.ambientColor.set(ambientColor);
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const mesh = BeClasses.DynamicCast(objects[i], CjsEveChildInteriorMesh);
      if (mesh !== null) mesh.SetAmbientColor(ambientColor);
    }
  }

  /**
   * Commits the dynamic's batches of one type; transparent ones in reverse area order, the Incarna order
   * (Tr2InteriorScene.cpp:609-632). Modelled on: EveSwarmRenderable::GetBatches (EveSwarm.cpp:35-52), which also
   * orders only its transparent batches.
   * Fix (Tr2InteriorScene.cpp:609-632; Carbon known defect CE-501): Carbon reverses a character's
   * transparent areas against a mesh order the client left arbitrary, so lashes and brows drew over hair and glasses on
   * some characters; the reversal is kept and the hair and accessories meshes come first in the model
   * (`CjsAvatarDataBuildStep.meshesFirst`), so they draw after the head's transparent areas.
   *
   * @param {TriRenderBatchAccumulator} batches The accumulator.
   * @param {string} batchType A TriBatchType.
   * @param {CjsSpaceInteriorPerObjectData} perObjectData This renderable's per-object data.
   * @param {number} [_reason] A Tr2RenderReason.
   * @returns {void}
   */
  GetBatches(batches, batchType, perObjectData, _reason)
  {
    if (batchType !== TriBatchType.TRIBATCHTYPE_TRANSPARENT)
    {
      this._CommitAreas(batches, batchType, perObjectData);
      // Ours: the depth list also takes the transparent areas that have a Depth technique.
      if (batchType === TriBatchType.TRIBATCHTYPE_DEPTH) this._CommitDepthTechniqueTransparents(batches, perObjectData);
      return;
    }

    const scratch = CjsEveChildInteriorAvatar.scratch, accumulator_0 = scratch.accumulator_0;
    this._CommitAreas(accumulator_0, batchType, perObjectData);
    const list = accumulator_0.GetBatches();
    for (let i = list.length - 1; i >= 0; i--) batches.Commit(list[i]);
    accumulator_0.Clear();
  }

  /**
   * Commits one batch per displayed area of the dynamic's model in one list, each with its joints of both frames
   * copied through the area's joint mapping, as `Tr2IntSkinnedObject::GetBatches` commits its areas.
   *
   * @adapted the area data is the space pair, which also copies last frame's joints; the transparent depth is taken
   *   at the composed world transform, the shared lazy geometry allocator stands for native arenas, and each area
   *   copies the object's user data for objectId picking, as Tr2IntSkinnedObject.GetBatches does. The winding is
   *   reversed under a mirrored world transform, as EveChildMesh's batches are (EveChildMesh.cpp:990). Each area keeps
   *   one data object, its joints filled in place at its first commit of a device frame and kept for the frame's other
   *   lists, where Carbon allocates one from the batch accumulator and copies the joints at every commit
   *   (Tr2IntSkinnedObject.cpp:266, :287-292): every list of a frame takes the same joints, and a frame's batches are
   *   drawn before the next frame commits. With no device every commit fills, as `Tr2Effect.IsGood` renews.
   * @param {TriRenderBatchAccumulator} batches The accumulator.
   * @param {string} batchType A TriBatchType.
   * @param {CjsSpaceInteriorPerObjectData} perObjectData This renderable's per-object data.
   * @param {?string[]} [techniques=null] When given, only the areas whose effect has every one of these techniques
   *   (`_HasTechniques`), the cloth's included.
   * @returns {void}
   */
  _CommitAreas(batches, batchType, perObjectData, techniques = null)
  {
    const dynamic = this.dynamic;
    if (!dynamic.DoDisplay()) return;

    const depth = batchType === TriBatchType.TRIBATCHTYPE_TRANSPARENT
      ? Tr2IntSkinnedObject.transparentDepth(dynamic, perObjectData.worldTransform) : 0xffffffff;

    const model = dynamic.visualModel;
    const skinned = model.GetSkeleton() !== null;
    const meshes = model.GetMeshes();
    // Carbon builds each area's batch by value and Commit copies it (Tr2IntSkinnedObject.cpp:308-310); one is reused.
    const batch_0 = CjsEveChildInteriorAvatar.scratch.batch_0;
    const frame = CjsEveChildInteriorAvatar._GetFrame();
    for (let index = 0; index < meshes.length; index++)
    {
      const mesh = meshes[index];
      if (!mesh || !mesh.GetDisplay()) continue;
      const areas = mesh.GetAreas(batchType);
      if (!areas) continue;
      const geometry = mesh.GetGeometryResource();
      if (!geometry || !geometry.IsGood()) continue;
      const meshIndex = mesh.GetMeshIndex();
      if (meshIndex < 0 || meshIndex >= geometry.GetMeshCount()) continue;
      const lod = geometry.GetMeshLod__LodIndex(meshIndex, 0);
      if (!lod || !CreateLodAllocations(geometry, meshIndex, lod, Tr2RenderContext_GetMainThreadRenderContext())) continue;

      for (let areaIndex = 0; areaIndex < areas.length; areaIndex++)
      {
        const area = areas[areaIndex], effect = area.GetMaterialInterface();
        if (!area.GetDisplay() || !effect) continue;
        // Asked before the area is filled, so an area the list leaves out costs no joint copy.
        if (techniques !== null && !CjsEveChildInteriorAvatar._HasTechniques(effect, techniques)) continue;
        const count = area.GetJointCount();
        if (count > TR2_MAX_BONES_PER_MESHAREA) continue;

        let data = this._areaData.get(area);
        if (data === undefined) this._areaData.set(area, data = new CjsSpaceInteriorPerAreaData());
        data.SetPickingPointer(perObjectData.GetPickingPointer());
        data.SetUserData(perObjectData.GetUserData());
        if (frame === -1 || data.jointFrame !== frame)
        {
          data.FillJoints(skinned ? area.GetJointMappingAnimRig() : null, count, perObjectData);
          data.jointFrame = frame;
        }
        data.SetPerObjectData(perObjectData);

        const batch = mesh.CreateGeometryBatch(geometry, area, data, this._reverseWinding, lod, batch_0);
        if (batch)
        {
          batch.depth = depth;
          batches.Commit(batch);
        }
      }
    }

    this._CommitCloth(batches, batchType, perObjectData, depth);
  }

  /**
   * Gathers the dynamic's garments' batches in one list while it simulates cloth, in the decal, decal pre-pass,
   * transparent, depth-normal and depth lists, through `Tr2ClothingActor.gatherBatches`.
   * Modelled on: Tr2IntSkinnedObject::GetBatches (Interior/Tr2IntSkinnedObject.cpp:238-247 at trinity dbc510a98~1)
   * @param {TriRenderBatchAccumulator} batches The accumulator.
   * @param {number} batchType A TriBatchType.
   * @param {CjsSpaceInteriorPerObjectData} perObjectData This renderable's per-object data.
   * @param {number} depth The transparent sort key.
   * @returns {void}
   */
  _CommitCloth(batches, batchType, perObjectData, depth)
  {
    const dynamic = this.dynamic;
    if (!dynamic.lod.IsSimulatingCloth(Tr2SkinnedObject.maxClothLod)) return;
    if (batchType !== TriBatchType.TRIBATCHTYPE_DECAL
      && batchType !== TriBatchType.TRIBATCHTYPE_DECAL_PREPASS
      && batchType !== TriBatchType.TRIBATCHTYPE_TRANSPARENT
      && batchType !== TriBatchType.TRIBATCHTYPE_DEPTHNORMAL
      && batchType !== TriBatchType.TRIBATCHTYPE_DEPTH) return;
    Tr2ClothingActor.gatherBatches(dynamic.clothMeshes, batches, batchType, perObjectData, depth);
  }

  /**
   * Commits the dynamic's transparent areas whose effect has a Depth technique into the depth list, so the space
   * depth pass, which draws that technique, writes the depth of their solid pixels: detailed hair's Depth clips where
   * its Main pass 0 keeps, so the later colour passes test against the hair's own solid layer. Areas without the
   * technique are not committed.
   *
   * @adapted ours, no Carbon counterpart: Carbon's interior writes that depth in its colour pass; space holds it read-only there.
   * @param {TriRenderBatchAccumulator} batches The depth accumulator.
   * @param {CjsSpaceInteriorPerObjectData} perObjectData This renderable's per-object data.
   * @returns {void}
   */
  _CommitDepthTechniqueTransparents(batches, perObjectData)
  {
    this._CommitAreas(batches, TriBatchType.TRIBATCHTYPE_TRANSPARENT, perObjectData, DEPTH_TECHNIQUES);
  }

  /**
   * Whether an area's effect is good and its shader has every technique given. Asking renews the effect, as
   * committing the area does (`Tr2MeshBase.CreateGeometryBatch`), so an area a list leaves out is renewed all the same.
   * @param {Tr2Effect} effect The area's effect.
   * @param {string[]} techniques The technique names.
   * @returns {boolean}
   */
  static _HasTechniques(effect, techniques)
  {
    if (!effect.IsGood()) return false;
    const shader = effect.GetShaderStateInterface();
    for (let i = 0; i < techniques.length; i++) if (shader.GetTechniqueIndex(techniques[i]) < 0) return false;
    return true;
  }

  /**
   * The device frame an area's joints are filled for, taken as `Tr2Effect.IsGood` takes it: the device's frame counter
   * (`Tr2Renderer::GetCurrentFrameCounter`), or -1 with no device, when every commit fills.
   * @returns {number}
   */
  static _GetFrame()
  {
    const device = trinity.device;
    return device === null ? -1 : device.GetCurrentFrameCounter();
  }

  /**
   * This renderable's per-object data while the dynamic shows a model, as `Tr2IntSkinnedObject::GetPerObjectData`
   * gates its own (Tr2IntSkinnedObject.cpp:184-191). Modelled on: EveSwarmRenderable::GetPerObjectData
   * (EveSwarm.cpp:61-71).
   *
   * @param {TriRenderBatchAccumulator} _accumulator The accumulator collecting.
   * @returns {CjsSpaceInteriorPerObjectData|null}
   */
  GetPerObjectData(_accumulator)
  {
    const dynamic = this.dynamic;
    return dynamic.visualModel && dynamic.DoDisplay() ? this._perObjectData : null;
  }

  /**
   * Whether the dynamic has transparent batches. Modelled on: EveSwarmRenderable::HasTransparentBatches
   * (EveSwarm.cpp:99-107).
   *
   * @returns {boolean}
   */
  HasTransparentBatches()
  {
    return this.dynamic.HasTransparentBatches();
  }

  /**
   * The camera's distance from the composed world translation, so characters sort as ships do. Modelled on:
   * EveSwarmRenderable::GetSortValue (EveSwarm.cpp:54-59).
   *
   * @returns {number}
   */
  GetSortValue()
  {
    const scratch = CjsEveChildInteriorAvatar.scratch, vec3_0 = scratch.vec3_0;
    mat4.getTranslation(vec3_0, this._perObjectData.worldTransform);
    return vec3.distance(Tr2Renderer.GetViewPosition(), vec3_0);
  }

  /**
   * The pick identity: the dynamic's, as `EveSwarmRenderable::GetID` reports its owner (EveSwarm.cpp:205-212).
   *
   * @param {number} areaId The picked area.
   * @returns {object|null} The picked object, or null once the dynamic was removed.
   */
  GetID(areaId)
  {
    // EveSwarm.cpp:205-212: a pick resolved after the dynamic was removed finds no owner.
    if (this.dynamic === null) return null;
    return this.dynamic.GetID(areaId);
  }

  /**
   * The dynamic's picking categories, drawn with this renderable's batches, as `EveChildMesh::GetPickingBatches`
   * chooses them (EveChildMesh.cpp:929-955): an opaque pick takes the opaque and decal lists, so a click on a
   * decal-list area such as the head picks the character. `Tr2IntSkinnedObject::GetPickingBatches`
   * (Tr2IntSkinnedObject.cpp:513-528) takes only the opaque list.
   *
   * @adapted the character is an Eve child in a space scene, so it picks as EveChildMesh does.
   * @param {TriRenderBatchAccumulator} batches The accumulator.
   * @param {number} pickTypes Tr2PickType bits.
   * @param {CjsSpaceInteriorPerObjectData} perObjectData This renderable's per-object data.
   * @returns {void}
   */
  GetPickingBatches(batches, pickTypes, perObjectData)
  {
    if ((pickTypes & Tr2PickType.PICK_TYPE_PICKING) !== 0)
    {
      this.GetBatches(batches, TriBatchType.TRIBATCHTYPE_PICKING, perObjectData);
    }
    if ((pickTypes & Tr2PickType.PICK_TYPE_OPAQUE) !== 0)
    {
      this.GetBatches(batches, TriBatchType.TRIBATCHTYPE_OPAQUE, perObjectData);
      this.GetBatches(batches, TriBatchType.TRIBATCHTYPE_DECAL, perObjectData);
    }
    if ((pickTypes & Tr2PickType.PICK_TYPE_TRANSPARENT) !== 0)
    {
      this.GetBatches(batches, TriBatchType.TRIBATCHTYPE_TRANSPARENT, perObjectData);
      this.GetBatches(batches, TriBatchType.TRIBATCHTYPE_ADDITIVE, perObjectData);
    }
  }

  /**
   * Samples the scene's SH lighting at its character's world sphere into its per-object pixel block, faded in across
   * the low-detail threshold by the sphere's size on screen, for a holder that samples per character
   * (`CjsSpaceInterior.ShLightingSampling`). Modelled on: EveSpaceObject2::UpdateShLighting
   * (EveSpaceObject2.cpp:1394-1404).
   *
   * @adapted the position, the size on screen and the cutoff radius are its world sphere's, where a space object takes
   *   its world position, its estimate with children and its local radius.
   * @param {Tr2ShLightingManager} manager The scene's manager.
   * @param {object} updateContext The frame's EveUpdateContext.
   * @param {number} scale Its holder's gain on the scene's SH (`CjsSpaceInterior.shLightingScale`), applied to the sample.
   * @returns {void}
   */
  SampleShLighting(manager, updateContext, scale)
  {
    const coefficients = this._perObjectData.shLighting, sphere = this._worldBoundingSphere;
    coefficients.fill(0);
    if (sphere[3] > 0)
    {
      const diameter = updateContext.GetFrustum().GetPixelSizeAccrossEst(sphere);
      const low = updateContext.GetLowDetailThreshold();
      if (diameter > low)
      {
        const intensityFadeRadius = (updateContext.GetMediumDetailThreshold() - low) * 0.25;
        const intensity = Math.min(Math.max((diameter - low) / intensityFadeRadius, 0), 1);
        // The holder's gain scales the sample, as the manager's intensity scales it overall.
        manager.GetLighting(sphere, intensity * scale, sphere[3] * EveSpaceObject2.secondaryLightingRadiusCutoffFactor, coefficients);
      }
    }
    // Its interior meshes take the character's sample.
    this._HandOnShaderData();
  }

  /**
   * Whether it casts into a sun cascade: in a reflection pass only while its reflection mode reflects, as
   * `EveChildMesh::IsCastingShadow` (EveChildMesh.cpp:296), and only while its world sphere is in the shadow frustum
   * and larger there than its holder's `shadowSizeThreshold` in pixels, which it writes as its size in the shadow.
   * Modelled on: EveSwarmRenderable::IsCastingShadow (EveSwarm.cpp:242-267).
   *
   * @adapted the sphere is the dynamic's box under its holder's transform, where a swarmer takes its owner's sphere at
   *   its own translation; the threshold is the holder's, where the swarmer hard-codes 15 (EveSwarm.cpp:264); a
   *   length-one array stands for Carbon's float& sizeInShadow.
   * @param {TriFrustum} cameraFrustum The camera frustum.
   * @param {IEveShadowFrustum} shadowFrustum The cascade's frustum.
   * @param {number} renderReason A Tr2RenderReason.
   * @param {number[]} sizeInShadow Receives its size in the shadow map, in pixels, at index 0.
   * @returns {boolean}
   */
  IsCastingShadow__ShadowFrustum(cameraFrustum, shadowFrustum, renderReason, sizeInShadow)
  {
    if (this._owner === null) return false;
    const reflection = renderReason === Tr2RenderReason.TR2RENDERREASON_REFLECTION;
    if (reflection && !EntityComponents.shouldReflect(this.reflectionMode)) return false;

    const sphere = this._worldBoundingSphere;
    if (sphere[3] <= 0) return false;

    sizeInShadow[0] = 0;
    if (shadowFrustum.IsVisible(cameraFrustum, sphere)) sizeInShadow[0] = shadowFrustum.GetSizeInShadow(sphere);
    return sizeInShadow[0] > this._owner.shadowSizeThreshold;
  }

  /**
   * Commits what casts into a cascade's list, which the cascades draw with each effect's `Shadow` technique: every
   * displayed opaque area, as Carbon's swarmer commits, and also the decal areas and the transparent areas that write
   * depth and cast. Modelled on: EveSwarmRenderable::GetShadowBatches (EveSwarm.cpp:269-298).
   *
   * @adapted the areas are committed as `GetBatches` commits them, at the model's one level of detail; a swarmer
   *   takes its mesh's level for the shadow's pixel size.
   * @adapted the decal areas (a head is one) cast, and so do the transparent areas whose effect has both a Depth and a
   *   Shadow technique (hair, whose solid pixels write depth); Carbon's swarmer casts its opaque areas alone. Lashes,
   *   brows, eye wetness and glass lie on a surface and have no Depth technique, so they cast nothing.
   * @param {TriRenderBatchAccumulator} batches The cascade's accumulator.
   * @param {CjsSpaceInteriorPerObjectData} perObjectData What `GetShadowPerObjectData` gave.
   * @param {number} _shadowPixelSize Its size in the shadow map; unused.
   * @returns {void}
   */
  GetShadowBatches(batches, perObjectData, _shadowPixelSize)
  {
    this._CommitAreas(batches, TriBatchType.TRIBATCHTYPE_OPAQUE, perObjectData);
    this._CommitAreas(batches, TriBatchType.TRIBATCHTYPE_DECAL, perObjectData);
    this._CommitAreas(batches, TriBatchType.TRIBATCHTYPE_TRANSPARENT, perObjectData, SHADOW_TECHNIQUES);
  }

  /**
   * Its per-object data for a cascade: the one it draws with. Modelled on: EveSwarmRenderable::GetShadowPerObjectData
   * (EveSwarm.cpp:300-303).
   *
   * @param {TriRenderBatchAccumulator} accumulator The cascade's accumulator.
   * @returns {CjsSpaceInteriorPerObjectData|null}
   */
  GetShadowPerObjectData(accumulator)
  {
    return this.GetPerObjectData(accumulator);
  }

  /**
   * Registers itself as a shadow caster in its registry while it casts (`castShadow`), and as a reflection renderable
   * while its reflection mode reflects, as `EveChildMesh::RegisterComponents` (EveChildMesh.cpp:244-247). Modelled on:
   * EveSwarmRenderable::RegisterComponents (EveSwarm.cpp:306-313).
   *
   * @returns {void}
   */
  RegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry === null || !this.display) return;
    if (EntityComponents.shouldReflect(this.reflectionMode)) registry.RegisterComponent(EveComponentType.ReflectionRenderable, this);
    if (this.castShadow) registry.RegisterComponent(EveComponentType.ShadowCaster, this);

    // Its children join its registry, as EveChildContainer registers its objects (EveChildContainer.cpp:262-292).
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const entity = BeClasses.QueryThisInterface(objects[i], EveEntity, objects[i].constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
      if (entity) entity.Register(registry);
    }
  }

  /**
   * Registers again when it is shown or hidden or its reflection mode changes, as `EveChildMesh` re-registers on a
   * change of `display` or `reflectionMode` (EveChildMesh.cpp:189-194).
   *
   * @param {string} propertyName The member that changed.
   * @returns {boolean}
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "display") || IsMatch(propertyName, "reflectionMode")) this.ReRegister();
    return true;
  }

  /**
   * Its children take it as their parent and its owner: a load or `from` fills `objects` without the list's insert.
   * Modelled on: EveChildContainer::Initialize (EveChildContainer.cpp:65-76), which registers its objects so.
   *
   * @returns {boolean} True.
   */
  Initialize()
  {
    this.RegisterChildren(this.objects);
    return true;
  }

  /**
   * Its children's list consequences, as `EveChildContainer` handles its objects (EveChildContainer.cpp:145-177): an
   * inserted child takes it as parent and its owner, and joins its registry while it is in one; a removed child leaves
   * both. A load sends nothing: its children are registered at `Initialize`.
   *
   * @param {number} event BLUELISTEVENT bits.
   * @param {number} _key The index of the change.
   * @param {number} _key2 The second index of the change.
   * @param {*} value The child inserted or removed.
   * @param {BlueList} list The list that changed.
   * @returns {void}
   */
  OnListModified(event, _key, _key2, value, list)
  {
    if (list !== this.objects || (event & BLUELISTEVENT.BELIST_LOADING) !== 0) return;
    const masked = event & BLUELISTEVENT.BELIST_EVENTMASK, registry = this.IsInRegistry() ? this.GetComponentRegistry() : null;
    if (masked === BLUELISTEVENT.BELIST_INSERTED)
    {
      this.RegisterChild(value);
      if (registry !== null) value.Register(registry);
    }
    else if (masked === BLUELISTEVENT.BELIST_REMOVED)
    {
      if (registry !== null) value.UnRegister(registry);
      this.UnregisterChild(value);
    }
  }

  /**
   * Its owner, handed on to its children, as `EveChildContainer::SetOwner` does (EveChildContainer.cpp:1111-1121).
   *
   * @param {object|null} owner The owner.
   * @returns {void}
   */
  SetOwner(owner)
  {
    EveSpaceObjectChild.prototype.SetOwner.call(this, owner);
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++) objects[i].SetOwner(owner);
  }

  /**
   * Carbon's bare IsCastingShadow, routing to the shadow-frustum or the position form (IEveShadowCaster.h:144-145).
   *
   * @implemented
   * @param {TriFrustum} cameraFrustum The camera frustum.
   * @param {*} second A shadow frustum, or a position.
   * @param {*} third The render reason, or a radius.
   * @param {*} fourth The size-in-shadow out value, or the render reason.
   * @returns {boolean}
   * @carbon
   * @delegates IEveShadowCaster#IsCastingShadow
   */
  IsCastingShadow(cameraFrustum, second, third, fourth)
  {
    return IEveShadowCaster.prototype.IsCastingShadow.call(this, cameraFrustum, second, third, fourth);
  }

  /**
   * Carbon's IsCastingShadow( cameraFrustum, position, radius, renderReason ) (IEveShadowCaster.h:145): false, as the
   * swarmer does not override it.
   *
   * @implemented
   * @param {TriFrustum} cameraFrustum The camera frustum.
   * @param {vec3} position The sphere centre.
   * @param {number} radius The sphere radius.
   * @param {number} renderReason A Tr2RenderReason.
   * @returns {boolean}
   * @carbon
   * @delegates IEveShadowCaster#IsCastingShadow__PositionRadius
   */
  IsCastingShadow__PositionRadius(cameraFrustum, position, radius, renderReason)
  {
    return IEveShadowCaster.prototype.IsCastingShadow__PositionRadius.call(this, cameraFrustum, position, radius, renderReason);
  }

  /**
   * Carbon's PushRtGeometry (IEveShadowCaster.h:152): nothing, as the swarmer does not override it.
   *
   * @implemented
   * @param {Tr2RaytracingManager} raytracingManager The raytracing manager.
   * @returns {void}
   * @carbon
   * @delegates IEveShadowCaster#PushRtGeometry
   */
  PushRtGeometry(raytracingManager)
  {
    return IEveShadowCaster.prototype.PushRtGeometry.call(this, raytracingManager);
  }

  /**
   * Carbon's MarkRtDirty (IEveShadowCaster.h:155): nothing, as the swarmer does not override it.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates IEveShadowCaster#MarkRtDirty
   */
  MarkRtDirty()
  {
    return IEveShadowCaster.prototype.MarkRtDirty.call(this);
  }

  /**
   * Carbon's IsShadowCastingDirty (IEveShadowCaster.h:158): false, as the swarmer does not override it.
   *
   * @implemented
   * @returns {boolean}
   * @carbon
   * @delegates IEveShadowCaster#IsShadowCastingDirty
   */
  IsShadowCastingDirty()
  {
    return IEveShadowCaster.prototype.IsShadowCastingDirty.call(this);
  }

  /**
   * Whether it belongs to a component registry.
   * Carbon: EveEntity::IsInRegistry (EveEntity.cpp:52-55), inherited unchanged.
   *
   * @implemented
   * @returns {boolean}
   * @carbon
   * @delegates EveEntity#IsInRegistry
   */
  IsInRegistry()
  {
    return EveEntity.prototype.IsInRegistry.call(this);
  }

  /**
   * Joins a component registry, leaving the previous one first.
   * Carbon: EveEntity::Register (EveEntity.cpp:59-78), inherited unchanged.
   *
   * @implemented
   * @param {EveComponentRegistry|null} registry The registry to join.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#Register
   */
  Register(registry)
  {
    return EveEntity.prototype.Register.call(this, registry);
  }

  /**
   * Leaves the given registry when it is the one it is in.
   * Carbon: EveEntity::UnRegister (EveEntity.cpp:82-95), inherited unchanged.
   *
   * @implemented
   * @param {EveComponentRegistry|null} registry The registry to leave.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#UnRegister
   */
  UnRegister(registry)
  {
    return EveEntity.prototype.UnRegister.call(this, registry);
  }

  /**
   * Asks its registry to re-evaluate its components.
   * Carbon: EveEntity::ReRegister (EveEntity.cpp:97-103), inherited unchanged.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates EveEntity#ReRegister
   */
  ReRegister()
  {
    return EveEntity.prototype.ReRegister.call(this);
  }

  /**
   * Unregisters its children from its registry, the objects RegisterComponents registered. Its own shadow-caster entry
   * goes with EveEntity::UnRegister, which releases every component of the entity before it calls this
   * (EveEntity.cpp:82-95). Modelled on: EveChildContainer::UnRegisterComponents (EveChildContainer.cpp:294-310).
   *
   * @returns {void}
   */
  UnRegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry === null) return;

    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const entity = BeClasses.QueryThisInterface(objects[i], EveEntity, objects[i].constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
      if (entity) entity.UnRegister(registry);
    }
  }

  /**
   * The registry it belongs to, or null.
   * Carbon: EveEntity::GetComponentRegistry (EveEntity.cpp:105-108), inherited unchanged.
   *
   * @implemented
   * @returns {EveComponentRegistry|null}
   * @carbon
   * @delegates EveEntity#GetComponentRegistry
   */
  GetComponentRegistry()
  {
    return EveEntity.prototype.GetComponentRegistry.call(this);
  }

  /**
   * The registry slot index recorded for a component bit.
   * Carbon: EveEntity::GetComponentIndex (EveEntity.cpp:110-117), inherited unchanged.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @returns {number|undefined}
   * @carbon
   * @delegates EveEntity#GetComponentIndex
   */
  GetComponentIndex(componentBit)
  {
    return EveEntity.prototype.GetComponentIndex.call(this, componentBit);
  }

  /**
   * Records the slot index a registry assigned for a component bit.
   * Carbon: EveEntity::SetComponentState (EveEntity.cpp:119-133), inherited unchanged.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @param {number} index The slot index.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#SetComponentState
   */
  SetComponentState(componentBit, index)
  {
    return EveEntity.prototype.SetComponentState.call(this, componentBit, index);
  }

  /**
   * Drops the recorded slot index for a component bit.
   * Carbon: EveEntity::RemoveComponentState (EveEntity.cpp:135-142), inherited unchanged.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#RemoveComponentState
   */
  RemoveComponentState(componentBit)
  {
    return EveEntity.prototype.RemoveComponentState.call(this, componentBit);
  }

  /** Scratch: the accumulator a character's transparent batches are gathered in before the reversed commit; the batch each area is built in. */
  static scratch = {
    accumulator_0: new TriRenderBatchAccumulator(),
    batch_0: new Tr2RenderBatch(),
    box3_0: box3.create(),
    vec3_0: vec3.create(),
    vec3_1: vec3.create()
  };
}
