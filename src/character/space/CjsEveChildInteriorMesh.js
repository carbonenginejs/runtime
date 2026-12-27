import { meta } from "#schema";
import { mat4 } from "#math/mat4";
import { TriBatchType } from "#consts/graphics";
import { EveChildMesh } from "../../trinity/eve/child/EveChildMesh.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../trinity/core/context/Tr2RenderContext.js";
import { CreateLodAllocations } from "../../trinity/core/mesh/TriGeometryResAllocations.js";
import { Tr2RenderBatch } from "../../trinity/core/batch/TriRenderBatch/Tr2RenderBatch.js";
import { TR2_MAX_BONES_PER_MESHAREA } from "../trinity/trinityCore/Tr2PerObjectDataSkinned.js";
import { CjsSpaceInteriorPerAreaData } from "./CjsSpaceInteriorPerAreaData.js";
import { CjsSpaceInteriorPerObjectData } from "./CjsSpaceInteriorPerObjectData.js";

/**
 * A skinned mesh carried by an interior's character in a space scene, such as a pair of wings: an `EveChildMesh` in all
 * but its drawing. It keeps `EveChildMesh`'s members and update: its own `animationUpdater` bound to its mesh, which
 * plays its clips; its `transformModifiers`, applied with the bones its parent hands it, so an
 * `EveChildModifierAttachToBone` carries it on one of its character's bones; its display, bounds, shadow casting and
 * registration. It draws through the character path instead: the character per-object pair
 * (`CjsSpaceInteriorPerObjectData`, one `CjsSpaceInteriorPerAreaData` per area) that the V5 character entries read, so
 * its areas take the character shaders. Its parent is the character's holder (`CjsEveChildInteriorAvatar`), which hands
 * it the character's skinning palette and its interior's lighting inputs.
 *
 * A bridge until characters take V5 texture inputs.
 *
 * Ours: Carbon draws no interior object in a space scene.
 *
 * Modelled on: EveChildMesh (trinity/trinity/Eve/SpaceObject/Children/EveChildMesh.h:58-336)
 */
@meta.define({
  name: "CjsEveChildInteriorMesh",
  chainTo: EveChildMesh
})
export class CjsEveChildInteriorMesh extends EveChildMesh
{

  /** The character per-object pair every pass of a frame draws with. */
  _interiorData = new CjsSpaceInteriorPerObjectData();

  /** Each drawn area's data, by area, kept from frame to frame. */
  _interiorAreaData = new WeakMap();

  /** The geometry its mesh's areas were bound for (`_BindAreas`). */
  _boundGeometry = null;

  /** Its mesh's joint names, in its geometry's binding order: the order of its updater's mesh palette. */
  _boundJointNames = null;

  /**
   * `EveChildMesh::UpdateAsyncronous`, then this frame's character data: its world transform, after its transform
   * modifiers, and its updater's mesh palette, with last frame's kept for the velocity map.
   *
   * @adapted the drawing data is the character pair, where EveChildMesh fills the space object's
   *   (EveChildMesh.cpp:995-1025); its mesh's areas are bound to the palette's own joint order (`_BindAreas`).
   * @param {EveUpdateContext} updateContext The frame's update context.
   * @param {EveChildUpdateParams} params Its parent's child parameters: its world transform and bones.
   * @returns {mat4} The world transform.
   */
  UpdateAsyncronous(updateContext, params)
  {
    const world = super.UpdateAsyncronous(updateContext, params);
    // A mesh whose geometry has not loaded has no palette yet (EveChildMesh's empty bone list), and nothing to draw.
    const bones = this.GetBoneTransforms().bones;
    if (bones === null) return world;
    this._interiorData.Update(this.worldTransform, CjsEveChildInteriorMesh._identity, bones);
    this._BindAreas();
    return world;
  }

  /**
   * Binds its mesh's areas to its updater's mesh palette: each area's joint mapping indexes the palette by the joint's
   * place in its geometry's bindings, as `EveChildMesh`'s updater, bound to the mesh (`SetUseMeshBinding`,
   * EveChildMesh.cpp:210-224), orders its palette.
   *
   * @adapted the character path reads each area's joints through its mapping (`Tr2MeshBase.BindToRig`), where
   *   EveChildMesh's shader reads the mesh palette directly.
   * @returns {void}
   */
  _BindAreas()
  {
    const mesh = this.mesh;
    if (mesh === null) return;
    const geometry = mesh.GetGeometryResource();
    if (geometry === null || !geometry.IsPrepared()) return;

    if (this._boundGeometry !== geometry)
    {
      const meshData = geometry.GetMeshData(mesh.GetMeshIndex());
      if (!meshData) return;
      const bindings = meshData.jointBindings, names = new Array(bindings.length); // alloc: once per geometry
      for (let i = 0; i < bindings.length; i++) names[i] = bindings[i].name;
      this._boundJointNames = names;
      this._boundGeometry = geometry;
    }
    // Every name is one of the geometry's own, so the render rig, which only resolves missing names, is not needed.
    mesh.BindToRig(this._boundJointNames, this._boundJointNames.length, null);
  }

  /**
   * Its character per-object data while it shows a mesh.
   *
   * @adapted the character pair, where EveChildMesh uploads its palette to the bone ring with space object data
   *   (EveChildMesh.cpp:860-910).
   * @param {TriRenderBatchAccumulator} _accumulator The accumulator collecting.
   * @returns {CjsSpaceInteriorPerObjectData|null}
   */
  GetPerObjectData(_accumulator)
  {
    return this.display && this.mesh ? this._interiorData : null;
  }

  /**
   * Its per-object data for a shadow pass: the one it draws with.
   *
   * @param {TriRenderBatchAccumulator} accumulator The accumulator collecting.
   * @returns {CjsSpaceInteriorPerObjectData|null}
   */
  GetShadowPerObjectData(accumulator)
  {
    return this.GetPerObjectData(accumulator);
  }

  /**
   * Commits its mesh's areas of one list, as `EveChildMesh::GetBatches` does.
   *
   * @adapted each area carries its joints in character per-area data; overlays and attachments, which read space
   *   object data, are not drawn; the mesh draws at its first level of detail.
   * @param {TriRenderBatchAccumulator} batches The accumulator.
   * @param {string} batchType A TriBatchType.
   * @param {CjsSpaceInteriorPerObjectData} perObjectData Its per-object data.
   * @param {number} [_reason] A Tr2RenderReason.
   * @returns {boolean} Whether a batch was committed.
   */
  GetBatches(batches, batchType, perObjectData, _reason)
  {
    if (!this.display || !this.mesh) return false;
    return this._CommitAreas(batches, batchType, perObjectData);
  }

  /**
   * Commits its opaque areas into a shadow pass, as `EveChildMesh::GetShadowBatches` does.
   *
   * @adapted the areas carry character per-area data (`GetBatches`).
   * @param {TriRenderBatchAccumulator} batches The accumulator.
   * @param {CjsSpaceInteriorPerObjectData} perObjectData Its per-object data.
   * @param {number} [_shadowPixelSize] Its size in the shadow map; unused.
   * @returns {boolean} Whether a batch was committed.
   */
  GetShadowBatches(batches, perObjectData, _shadowPixelSize)
  {
    if (!this.display || !this.mesh || !this._hasUpdated) return false;
    return this._CommitAreas(batches, TriBatchType.TRIBATCHTYPE_OPAQUE, perObjectData);
  }

  /**
   * Commits one batch per displayed area of its mesh in one list, each with its joints of both frames copied through
   * the area's joint mapping (`CjsSpaceInteriorPerAreaData.FillJoints`).
   * @param {TriRenderBatchAccumulator} batches The accumulator.
   * @param {string} batchType A TriBatchType.
   * @param {CjsSpaceInteriorPerObjectData} perObjectData Its per-object data.
   * @returns {boolean} Whether a batch was committed.
   */
  _CommitAreas(batches, batchType, perObjectData)
  {
    const mesh = this.mesh, areas = mesh.GetAreas(batchType);
    if (!areas || areas.length === 0) return false;
    const geometry = mesh.GetGeometryResource();
    if (geometry === null || !geometry.IsGood()) return false;
    const meshIndex = mesh.GetMeshIndex();
    if (meshIndex < 0 || meshIndex >= geometry.GetMeshCount()) return false;
    const lod = geometry.GetMeshLod__LodIndex(meshIndex, 0);
    if (!lod || !CreateLodAllocations(geometry, meshIndex, lod, Tr2RenderContext_GetMainThreadRenderContext())) return false;

    const batch_0 = CjsEveChildInteriorMesh.scratch.batch_0;
    let committed = false;
    for (let index = 0; index < areas.length; index++)
    {
      const area = areas[index], effect = area.GetMaterialInterface();
      if (!area.GetDisplay() || !effect) continue;
      const count = area.GetJointCount();
      if (count > TR2_MAX_BONES_PER_MESHAREA) continue;

      let data = this._interiorAreaData.get(area);
      if (data === undefined) this._interiorAreaData.set(area, data = new CjsSpaceInteriorPerAreaData());
      data.SetPickingPointer(perObjectData.GetPickingPointer());
      data.SetUserData(perObjectData.GetUserData());
      data.FillJoints(area.GetJointMappingAnimRig(), count, perObjectData);
      data.SetPerObjectData(perObjectData);

      const batch = mesh.CreateGeometryBatch(geometry, area, data, this._reverseWinding, lod, batch_0);
      if (batch)
      {
        batches.Commit(batch);
        committed = true;
      }
    }
    return committed;
  }

  /**
   * Takes the SH lighting its parent hands it into its per-object pixel block.
   * @param {Float32Array} shLighting Seven SH coefficients.
   * @returns {void}
   */
  SetShaderData(shLighting)
  {
    this._interiorData.shLighting.set(shLighting);
  }

  /**
   * Takes its interior's character lighting settings into its per-object pixel block.
   * @param {Float32Array} lighting The settings' sixteen registers, 64 floats.
   * @returns {void}
   */
  SetCharacterLighting(lighting)
  {
    this._interiorData.characterLighting.set(lighting);
  }

  /**
   * Takes its interior's ambient, linear, into its per-object pixel block.
   * @param {vec4} ambientColor The ambient.
   * @returns {void}
   */
  SetAmbientColor(ambientColor)
  {
    this._interiorData.ambientColor.set(ambientColor);
  }

  /** The skinning transform of a mesh whose palette is already in its own space. */
  static _identity = mat4.create();

  /** Scratch for area commits. */
  static scratch = {
    batch_0: new Tr2RenderBatch()
  };
}
