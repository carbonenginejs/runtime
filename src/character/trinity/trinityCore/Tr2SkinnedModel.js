// Source: trinity/trinity/Tr2SkinnedModel.h
// Source: trinity/trinity/Tr2SkinnedModel.cpp
import { exposure as be } from "#be";
import { blue, IsMatch, IInitialize, INotify, IListNotify } from "#blue";
import { type } from "#schema";
import { Tr2Model } from "./Tr2Model.js";
import { vec3 } from "#math/vec3";
import { mat4 } from "#math/mat4";
import { Tr2RenderBatch } from "../../../trinity/core/batch/TriRenderBatch/Tr2RenderBatch.js";
import { BLUELISTEVENT } from "#consts/blue";
import { Tr2PerAreaDataSkinned } from "./Tr2PerAreaDataSkinned.js";
import { TR2_MAX_BONES_PER_MESHAREA } from "./Tr2PerObjectDataSkinned.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../../trinity/core/context/Tr2RenderContext.js";
import { CreateLodAllocations } from "../../../trinity/core/mesh/TriGeometryResAllocations.js";
import { IBlueAsyncResNotifyTarget } from "../../../blue/interfaces/IBlueAsyncResNotifyTarget.js";

/** Carbon NO_SKELETON (Tr2SkinnedModel.cpp:10). */
const NO_SKELETON = 0xffffffff;

/** Carbon BoundingBoxInitialize's FLT_MAX (Utilities/BoundingBox.cpp:118-127). */
const FLT_MAX = 3.4028234663852886e38;

/**
 * Carbon's Tr2SkinnedModel (Tr2SkinnedModel.h:20-108): a model whose meshes are skinned to a named skeleton in its
 * geometry resource, and bound to an animation rig's bone list.
 *
 * Each batch owns its area's remapped palette through Tr2PerAreaDataSkinned.
 */
@be.define({
  name: "Tr2SkinnedModel",
  // Tr2SkinnedModel.h:21-25: the C++ base list, in Carbon's order.
  inherit: [ Tr2Model, IInitialize, INotify, IListNotify, IBlueAsyncResNotifyTarget ],
  // Tr2SkinnedModel_Blue.cpp:10-26, in Carbon's order.
  interfaces: [ IInitialize, INotify ],
  members: [
    [ be.ATTR, "geometryRes", be.READ ],
    [ be.ATTR_CHOOSER, "geometryResPath", be.READWRITE | be.NOTIFY | be.PERSIST, null ],
    [ be.ATTR, "skeletonName", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "skinScale", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "ResetAnimationBindings", be.WRAP, "ResetBindings" ]
  ],
  chainTo: Tr2Model
})
export class Tr2SkinnedModel extends Tr2Model
{
  /**
   * Scratch: the identity fallback, consumed while building one area's palette, and the box each mesh's bounds are
   * read into (`GetDynamicBoundingBox`), Carbon's by-value AxisAlignedBox.
   */
  static scratch = { mat4_0: mat4.create(), box_0: { min: vec3.create(), max: vec3.create() }, batch_0: new Tr2RenderBatch() };

  /**
   * Carbon GetBatches (h:36, cpp:107-137), preserving authored mesh traversal.
   *
   * @adapted no arena copy of the matrix is needed; the native helper never reads it.
   * @param {ITriRenderBatchAccumulator} batches The accumulator that receives the batches.
   * @param {number} batchType The TriBatchType being collected.
   * @param {mat4} m The world matrix; passed on but not read.
   * @param {Tr2PerObjectDataSkinned} data The object's skinned data, whose palette each area remaps.
   * @carbon
   */
  GetBatches(batches, batchType, m, data)
  {
    if (this._destroyed) return;
    if (!this.geometryRes && this.geometryResPath) this.Initialize();
    if (this.geometryRes) this.geometryRes.IsGood(this);
    for (const mesh of this.meshes)
    {
      if (!mesh) continue;
      const areas = mesh.GetAreas(batchType);
      if (areas) this._GetBatchesForArea(areas, mesh, batches, m, data);
    }
  }

  /**
   * Carbon's private GetBatchesForArea (h:104, cpp:32-105).
   *
   * @adapted geometry allocation uses the existing lazy Trinity owner, as in
   *   Tr2Model; JS constructs area objects instead of leasing native arena memory.
   *   Each area's data also copies the skinned data's user data, as Carbon's
   *   objectId picking revision did (92483097^, Tr2SkinnedModel.cpp:75), which our
   *   objectId picking reads (Tr2RenderContext.eveSpacePickingFramework).
   * @param {BlueList} areas The mesh's live area list for the batch type.
   * @param {Tr2Mesh} mesh The mesh the areas belong to.
   * @param {ITriRenderBatchAccumulator} batches The accumulator that receives the batches.
   * @param {mat4} _pm The world matrix; unused.
   * @param {Tr2PerObjectDataSkinned} skinnedData The object's skinned data, whose palette each area remaps.
   * @carbon
   */
  _GetBatchesForArea(areas, mesh, batches, _pm, skinnedData)
  {
    if (!mesh.GetDisplay()) return;
    const geometry = mesh.GetGeometryResource();
    if (!geometry || !geometry.IsGood()) return;
    const meshIndex = mesh.GetMeshIndex();
    const lod = geometry.GetMeshLod__LodIndex(meshIndex, 0);
    if (!lod || !CreateLodAllocations(geometry, meshIndex, lod, Tr2RenderContext_GetMainThreadRenderContext())) return;

    for (const area of areas)
    {
      if (!area.GetDisplay() || !area.GetMaterialInterface()) continue;
      const count = area.GetJointCount();
      if (count > TR2_MAX_BONES_PER_MESHAREA) continue;

      const areaData = new Tr2PerAreaDataSkinned();
      areaData.SetPickingPointer(skinnedData.GetPickingPointer());
      areaData.SetUserData(skinnedData.GetUserData());
      const mapping = area.GetJointMappingAnimRig();
      if (this._skeletonIx !== NO_SKELETON && mapping !== null)
      {
        areaData.SetJointCount(count);
        for (let joint = 0; joint < count; joint++)
        {
          areaData.SetJointTransform(joint, skinnedData.GetSkinningMatrix(mapping[joint]), 0);
        }
      }
      else
      {
        areaData.SetJointCount(TR2_MAX_BONES_PER_MESHAREA);
        const { mat4_0 } = Tr2SkinnedModel.scratch;
        mat4.identity(mat4_0);
        // The first twelve identity lanes match the native packed identity.
        for (let joint = 0; joint < TR2_MAX_BONES_PER_MESHAREA; joint++) areaData.SetJointTransform(joint, mat4_0, 0);
      }
      areaData.SetPerObjectData(skinnedData);
      // A scratch batch: the accumulator's Commit copies it.
      const batch = mesh.CreateGeometryBatch(geometry, area, areaData, false, lod, Tr2SkinnedModel.scratch.batch_0);
      if (batch) batches.Commit(batch);
    }
  }

  /** m_pBoneList: the bone list the meshes were last bound to. */
  _boneList = null;

  /**
   * m_numBones
   *
   * @carbon
   */
  _numBones = 0;

  /**
   * m_areAllMeshesBound
   *
   * @carbon
   */
  _areAllMeshesBound = false;

  /**
   * m_skeletonIx: the index of skeletonName in the geometry resource, or NO_SKELETON.
   *
   * @carbon
   */
  _skeletonIx = NO_SKELETON;

  /** Prevents a destroyed model from reacquiring expired resources. */
  _destroyed = false;

  /** m_geometryResPath (std::string) [READWRITE, NOTIFY, PERSIST] */
  @type.path("TriGeometryRes")
  geometryResPath = "";

  /**
   * m_geometryRes (TriGeometryResPtr) [READ]
   * Carbon: MAP_ATTRIBUTE (trinity/trinity/Tr2SkinnedModel_Blue.cpp:16).
   */
  @type.object.ref("TriGeometryRes")
  geometryRes = null;

  /** m_skeletonName (std::string) [READWRITE, NOTIFY, PERSIST] */


  @type.string
  skeletonName = "";

  /** m_skinScale (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  skinScale = vec3.fromValues(1, 1, 1);

  /**
   * Carbon OnModified (Tr2SkinnedModel.cpp:226-238): a new geometry path or skeleton name re-initialises.
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @param {string} propertyName The changed member's name.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "geometryResPath"))
    {
      this.Initialize();
    }
    else if (IsMatch(propertyName, "skeletonName"))
    {
      this.Initialize();
    }
    return true;
  }

  /**
   * Carbon Initialize (Tr2SkinnedModel.cpp:202-223): resets the skeleton and bindings, then acquires the geometry
   * resource, and RebuildCachedData selects the skeleton once it is prepared (at once when it already is).
   *
   * @adapted An expiring manager link replaces Carbon's native resource notify
   *   target, and the held geometry is dropped before the empty-path test.
   * @returns {boolean} true
   * @carbon
   * @invalidates _areAllMeshesBound
   */
  Initialize()
  {
    this._skeletonIx = NO_SKELETON;
    this._areAllMeshesBound = false;
    if (this.geometryRes)
    {
      this.geometryRes.RemoveNotifyTarget(this);
      this.geometryRes = null;
    }
    if (!this.geometryResPath)
    {
      return true;
    }
    this.geometryRes = blue.resMan.GetResource(this.geometryResPath);
    // Rebuilds at once when the geometry is already prepared.
    if (this.geometryRes) this.geometryRes.AddNotifyTarget(this);
    return true;
  }

  /**
   * Carbon OnListModified (Tr2SkinnedModel.cpp:276-283): an inserted mesh triggers rebinding.
   * Carbon declaration: Tr2SkinnedModel::OnListModified (trinity/trinity/Tr2SkinnedModel.h:60).
   *
   * @implemented
   * @param {number} event A `BLUELISTEVENT` value.
   * @carbon
   * @invalidates _areAllMeshesBound
   */
  OnListModified(event)
  {
    if (event === BLUELISTEVENT.BELIST_INSERTED)
    {
      // Trigger rebinding of meshes
      this._areAllMeshesBound = false;
    }
  }

  /**
   * Carbon ReleaseCachedData (Tr2SkinnedModel.cpp:240-243): forgets the selected skeleton.
   *
   * @implemented
   * @param {TriGeometryRes|null} [_resource] The releasing resource; unused.
   * @carbon
   */
  ReleaseCachedData(_resource = null)
  {
    this._skeletonIx = NO_SKELETON;
  }

  /**
   * Lets go of an expired geometry: the selected skeleton, then the reference.
   *
   * Carbon never expires a resource, so it has no such callback. resMan calls this when the link expires, and use reinitializes from geometryResPath.
   *
   * @param {TriGeometryRes} resource The expired geometry.
   * @returns {void}
   */
  RemoveCachedData(resource)
  {
    this.ReleaseCachedData(resource);
    if (this.geometryRes === resource) this.geometryRes = null;
    // The link goes with the expired data; ending the model unlinks in _Destructor, as Carbon's destructor does.
    resource.RemoveNotifyTarget(this);
  }

  /**
   * Releases the selected skeleton before removing the geometry notification link.
   * Carbon: ~Tr2SkinnedModel (trinity/trinity/Tr2SkinnedModel.cpp:23-30).
   * @adapted Manager-owned links replace Carbon's per-resource notify targets.
   * @returns {void}
   * @adapted Preserves the prior explicit Destruct fences and cached-slot clearing; graph dispatch owns base cleanup.
   */
  _Destructor()
  {
    this._destroyed = true;
    // Carbon ~Tr2SkinnedModel (Tr2SkinnedModel.cpp:23-30): ReleaseCachedData( m_geometryRes ), then the unlink only
    // when the geometry is set.
    this.ReleaseCachedData(this.geometryRes);
    if (this.geometryRes) this.geometryRes.RemoveNotifyTarget(this);
  }

  /**
   * Carbon RebuildCachedData (Tr2SkinnedModel.cpp:245-262): selects the first skeleton named skeletonName.
   *
   * @implemented
   * @param {TriGeometryRes|null} [_resource] - the notifying resource; the model reads its own geometryRes
   * @carbon
   */
  RebuildCachedData(_resource = null)
  {
    this._skeletonIx = NO_SKELETON;
    if (this.geometryRes)
    {
      const n = this.geometryRes.GetSkeletonCount();
      for (let i = 0; i < n; ++i)
      {
        const skel = this.geometryRes.GetSkeletonData(i);
        if (skel.name === this.skeletonName)
        {
          this._skeletonIx = i;
          break;
        }
      }
    }
  }

  /**
   * Carbon GetSkeleton (Tr2SkinnedModel.cpp:264-272).
   *
   * @implemented
   * @returns {object|null} the selected payload skeleton, or null when none is selected
   * @carbon
   */
  GetSkeleton()
  {
    if (this._destroyed) return null;
    if (!this.geometryRes && this.geometryResPath) this.Initialize();
    if (this.geometryRes && !this.geometryRes.IsGood(this)) return null;
    if (this._skeletonIx === NO_SKELETON)
    {
      return null;
    }

    return this.geometryRes.GetSkeletonData(this._skeletonIx);
  }

  /**
   * Carbon BindToRig (Tr2SkinnedModel.cpp:159-195): binds every mesh to boneList against the selected skeleton,
   * once per bone list unless forced or a mesh was not yet bound.
   *
   * @implemented
   * @param {string[]|null} boneList - the animation rig's bone names; null clears the binding
   * @param {number} numBones
   * @param {boolean} forceRebind
   * @carbon
   */
  BindToRig(boneList, numBones, forceRebind)
  {
    if (this._destroyed) return;
    if (!this.geometryRes && this.geometryResPath) this.Initialize();
    if (this.geometryRes && !this.geometryRes.IsGood(this)) return;
    if (!forceRebind && boneList === this._boneList && this._areAllMeshesBound)
    {
      return;
    }

    if (this._skeletonIx === NO_SKELETON)
    {
      return;
    }

    if (!boneList)
    {
      this._boneList = null;
      this._areAllMeshesBound = false;
      return;
    }

    const skel = this.geometryRes.GetSkeletonData(this._skeletonIx);

    forceRebind ||= !this._areAllMeshesBound; // if a reset was requested, make sure every mesh honors that
    this._areAllMeshesBound = true;
    for (const mesh of this.meshes)
    {
      if (!mesh.BindToRig(boneList, numBones, skel, forceRebind))
      {
        this._areAllMeshesBound = false;
      }
    }

    this._boneList = boneList;
    this._numBones = numBones;
  }

  /**
   * Carbon ResetBindings (Tr2SkinnedModel.cpp:197-200).
   *
   * @implemented
   */
  ResetBindings()
  {
    this._areAllMeshesBound = false;
  }

  /**
   * Carbon method ResetAnimationBindings -> ResetBindings (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   * @renamed ResetBindings
   * @carbon
   */
  ResetAnimationBindings()
  {
    this.ResetBindings();
  }

  /**
   * Carbon SetGeometryResPath (Tr2SkinnedModel.h:72-75): sets the path without re-initialising.
   *
   * @implemented
   * @param {string} path The geometry resource path.
   * @carbon
   */
  SetGeometryResPath(path)
  {
    this.geometryResPath = path;
  }

  /**
   * Carbon GetGeometryResPath (Tr2SkinnedModel.h:76-79).
   *
   * @implemented
   * @returns {string} The geometry resource path.
   * @carbon
   */
  GetGeometryResPath()
  {
    return this.geometryResPath;
  }

  /**
   * Carbon SetSkeletonName (Tr2SkinnedModel.h:80-83): sets the name without re-initialising.
   *
   * @implemented
   * @param {string} name The skeleton's name in the geometry resource.
   * @carbon
   */
  SetSkeletonName(name)
  {
    this.skeletonName = name;
  }

  /**
   * Carbon GetDynamicBoundingBox (Tr2SkinnedModel.cpp:285-299): the union of every mesh's skinned bounds under the
   * bone transforms.
   *
   * @implemented
   * @param {mat4[]} boneTransforms - the animation's bone transforms
   * @param {vec3} minBounds - receives the minimum
   * @param {vec3} maxBounds - receives the maximum
   * @returns {boolean} false when the model has no meshes
   * @carbon
   */
  GetDynamicBoundingBox(boneTransforms, minBounds, maxBounds)
  {
    if (!this.meshes.length)
    {
      return false;
    }

    vec3.set(minBounds, FLT_MAX, FLT_MAX, FLT_MAX);
    vec3.set(maxBounds, -FLT_MAX, -FLT_MAX, -FLT_MAX);

    // An indexed loop (a for...of over a BlueList allocates an iterator), each box read into scratch.
    const meshes = this.meshes, box_0 = Tr2SkinnedModel.scratch.box_0;
    for (let index = 0; index < meshes.length; index++)
    {
      const aabb = meshes[index].GetBounds(boneTransforms, null, 0, null, 0, box_0);
      if (aabb)
      {
        vec3.min(minBounds, minBounds, aabb.min);
        vec3.max(maxBounds, maxBounds, aabb.max);
      }
    }
    return true;
  }


}

