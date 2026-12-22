import { meta, type } from "#schema";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { TriBatchType } from "#consts/graphics";
import { Tr2PickType } from "#consts/graphics/tr2PickType";
import { ITr2Renderable } from "../../trinity/core/ITr2Renderable.js";
import { ITr2Pickable } from "../../trinity/core/ITr2Pickable.js";
import { Tr2Renderer } from "../../trinity/core/Tr2Renderer.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../trinity/core/context/Tr2RenderContext.js";
import { CreateLodAllocations } from "../../trinity/core/mesh/TriGeometryResAllocations.js";
import { TriRenderBatchAccumulator } from "../../trinity/core/batch/TriRenderBatch/TriRenderBatchAccumulator.js";
import { TR2_MAX_BONES_PER_MESHAREA } from "../trinity/trinityCore/Tr2PerObjectDataSkinned.js";
import { CjsSpaceInteriorPerAreaData } from "./CjsSpaceInteriorPerAreaData.js";
import { CjsSpaceInteriorPerObjectData } from "./CjsSpaceInteriorPerObjectData.js";

/** The technique the space depth pass draws (EveSpaceScene's depth pass renders its lists with "Depth"). */
const DEPTH_TECHNIQUE = "Depth";

/**
 * The renderable `CjsSpaceInterior` hands the space scene for one dynamic (an avatar) it holds, as `EveSwarm` hands
 * the scene one `EveSwarmRenderable` per member rather than the members (EveSwarm.cpp:916-926, :1000-1014). The
 * avatar, doll and slot are untouched: the renderable reads the dynamic's model, pose and skinning transform, and
 * draws them with per-object data of its own.
 *
 * That data is the space pair the V5 character entries read (`CjsSpaceInteriorPerObjectData`, one per area
 * `CjsSpaceInteriorPerAreaData`): the world transform is the holder's world times the dynamic's skinning transform,
 * and last frame's pose rides with this frame's for the velocity map. The holder advances it once per update
 * (`Update`), so every pass of a frame draws the same pair of poses. It walks the model's areas itself, as
 * `Tr2IntSkinnedObject::GetBatches` does with its own per-area data (Tr2IntSkinnedObject.cpp:195-313).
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
 * Ours: Carbon has no interior in space.
 *
 * Modelled on: EveSwarmRenderable (trinity/trinity/Eve/SpaceObject/EveSwarm.h:19-95)
 * Modelled on: Tr2IntSkinnedObject::GetBatches (trinity/trinity/Interior/Tr2IntSkinnedObject.cpp:195-313)
 */
@meta.define({
  name: "CjsSpaceInteriorDynamicRenderable",
  inherit: [ ITr2Renderable, ITr2Pickable ],
  interfaces: [ ITr2Renderable, ITr2Pickable ],
  members: []
})
export class CjsSpaceInteriorDynamicRenderable extends ITr2Renderable
{

  /** The dynamic it draws, as `EveSwarmRenderable::m_mesh` is the mesh it draws (EveSwarm.h:78). */
  @type.object.ref("ITr2InteriorDynamic")
  dynamic = null;

  /** The space per-object data every pass of a frame draws with, as `EveSwarmRenderable` keeps its own (EveSwarm.h:85-86). */
  _perObjectData = new CjsSpaceInteriorPerObjectData();

  /**
   * Binds the dynamic it draws; null unbinds it. Its next update starts both frames of the pose afresh. Modelled on:
   * EveSwarmRenderable::InitializeRenderable (EveSwarm.cpp:109-113).
   *
   * @param {ITr2InteriorDynamic|null} dynamic The dynamic.
   * @returns {void}
   */
  InitializeRenderable(dynamic)
  {
    this.dynamic = dynamic;
    this._perObjectData.ResetPose();
  }

  /**
   * Advances the per-object data one frame, after the holder has updated the dynamic: the dynamic's current skinning
   * transform and palette under the holder's world transform.
   *
   * @param {mat4} parentTransform The holder's world transform.
   * @returns {void}
   */
  Update(parentTransform)
  {
    const dynamic = this.dynamic;
    this._perObjectData.Update(parentTransform, dynamic.GetSkinningTransform(), dynamic.GetSkinningMatrices());
  }

  /**
   * Commits the dynamic's batches of one type; transparent ones in reverse area order, the Incarna order
   * (Tr2InteriorScene.cpp:609-632). Modelled on: EveSwarmRenderable::GetBatches (EveSwarm.cpp:35-52), which also
   * orders only its transparent batches.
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

    const { accumulator_0 } = CjsSpaceInteriorDynamicRenderable.scratch;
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
   *   copies the object's user data for objectId picking, as Tr2IntSkinnedObject.GetBatches does.
   * @param {TriRenderBatchAccumulator} batches The accumulator.
   * @param {string} batchType A TriBatchType.
   * @param {CjsSpaceInteriorPerObjectData} perObjectData This renderable's per-object data.
   * @returns {void}
   */
  _CommitAreas(batches, batchType, perObjectData)
  {
    const dynamic = this.dynamic;
    if (!dynamic.DoDisplay()) return;

    let depth = 0xffffffff;
    if (batchType === TriBatchType.TRIBATCHTYPE_TRANSPARENT)
    {
      const { vec3_0, vec3_1 } = CjsSpaceInteriorDynamicRenderable.scratch;
      vec3.set(vec3_0, 0, 0, 0);
      vec3.set(vec3_1, 0, 0, 0);
      dynamic.GetLocalBoundingBox(vec3_0, vec3_1);
      vec3.add(vec3_0, vec3_0, vec3_1);
      vec3.scale(vec3_0, vec3_0, 0.5);
      vec3.transformMat4(vec3_0, vec3_0, perObjectData.worldTransform);
      vec3.subtract(vec3_0, vec3_0, Tr2Renderer.GetViewPosition());
      const z = Math.min(Math.max((vec3.length(vec3_0) + dynamic.depthOffset) / Tr2Renderer.GetFrustumRadius(), 0), 1);
      depth = Math.fround(0xfffffff * (1 - z)) >>> 0;
    }

    const model = dynamic.visualModel;
    const skinned = model.GetSkeleton() !== null;
    for (const mesh of model.GetMeshes())
    {
      if (!mesh || !mesh.GetDisplay()) continue;
      const areas = mesh.GetAreas(batchType);
      if (!areas) continue;
      const geometry = mesh.GetGeometryResource();
      if (!geometry || !geometry.IsGood()) continue;
      const meshIndex = mesh.GetMeshIndex();
      if (meshIndex < 0 || meshIndex >= geometry.GetMeshCount()) continue;
      const lod = geometry.GetMeshLod__LodIndex(meshIndex, 0);
      if (!lod || !CreateLodAllocations(geometry, meshIndex, lod, Tr2RenderContext_GetMainThreadRenderContext())) continue;

      for (const area of areas)
      {
        if (!area.GetDisplay() || !area.GetMaterialInterface()) continue;
        const count = area.GetJointCount();
        if (count > TR2_MAX_BONES_PER_MESHAREA) continue;

        const data = new CjsSpaceInteriorPerAreaData();
        data.SetPickingPointer(perObjectData.GetPickingPointer());
        data.SetUserData(perObjectData.GetUserData());
        const mapping = area.GetJointMappingAnimRig();
        if (skinned && mapping !== null)
        {
          data.SetJointCount(count);
          for (let joint = 0; joint < count; joint++)
          {
            data.SetJointTransform(joint, perObjectData.GetSkinningMatrix(mapping[joint]), perObjectData.GetSkinningMatrixLast(mapping[joint]));
          }
        }
        else
        {
          const { mat4_0 } = CjsSpaceInteriorDynamicRenderable.scratch;
          data.SetJointCount(TR2_MAX_BONES_PER_MESHAREA);
          for (let joint = 0; joint < TR2_MAX_BONES_PER_MESHAREA; joint++) data.SetJointTransform(joint, mat4_0, mat4_0);
        }
        data.SetPerObjectData(perObjectData);

        const batch = mesh.CreateGeometryBatch(geometry, area, data, false, lod);
        if (batch)
        {
          batch.depth = depth;
          batches.Commit(batch);
        }
      }
    }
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
    const { accumulator_0 } = CjsSpaceInteriorDynamicRenderable.scratch;
    this._CommitAreas(accumulator_0, TriBatchType.TRIBATCHTYPE_TRANSPARENT, perObjectData);
    const list = accumulator_0.GetBatches();
    for (let i = 0; i < list.length; i++)
    {
      if (list[i].shader.GetTechniqueIndex(DEPTH_TECHNIQUE) >= 0) batches.Commit(list[i]);
    }
    accumulator_0.Clear();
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
    const { vec3_0 } = CjsSpaceInteriorDynamicRenderable.scratch;
    mat4.getTranslation(vec3_0, this._perObjectData.worldTransform);
    return vec3.distance(Tr2Renderer.GetViewPosition(), vec3_0);
  }

  /**
   * The pick identity: the dynamic's, as `EveSwarmRenderable::GetID` reports its owner (EveSwarm.cpp:205-212).
   *
   * @param {number} areaId The picked area.
   * @returns {object} The picked object.
   */
  GetID(areaId)
  {
    return this.dynamic.GetID(areaId);
  }

  /**
   * The dynamic's picking categories, drawn with this renderable's batches, as `Tr2IntSkinnedObject::GetPickingBatches`
   * chooses them (Tr2IntSkinnedObject.cpp:502-517).
   *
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
    }
    if ((pickTypes & Tr2PickType.PICK_TYPE_TRANSPARENT) !== 0)
    {
      this.GetBatches(batches, TriBatchType.TRIBATCHTYPE_TRANSPARENT, perObjectData);
      this.GetBatches(batches, TriBatchType.TRIBATCHTYPE_ADDITIVE, perObjectData);
    }
  }

  /** Scratch: the accumulator a character's transparent batches are gathered in before the reversed commit. */
  static scratch = {
    accumulator_0: new TriRenderBatchAccumulator(),
    vec3_0: vec3.create(),
    vec3_1: vec3.create(),
    mat4_0: mat4.create()
  };
}
