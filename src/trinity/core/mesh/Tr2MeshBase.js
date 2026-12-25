import { BeClasses } from "#exposure/registry";
// Source: trinity/trinity/Tr2MeshBase.h
// Source: trinity/trinity/Tr2MeshBase.cpp
// Source: trinity/trinity/Tr2MeshBase_Blue.cpp
import { exposure as be } from "#be";
import { Tr2MeshArea } from "./Tr2MeshArea.js";
import { BLUELISTEVENT } from "#consts/blue";
import { BlueList, IListNotify } from "#blue";
import { vec3 } from "#math/vec3";
import { box3 } from "#math/box3";
import { Tr2MaterialBoundsAdjustment } from "../../utilities/Tr2MaterialBoundsAdjustment.js";
import { meta, type } from "#schema";
import { TriGeometryRes } from "#trinity/resources/geometry";
import { TriBatchType } from "#consts/graphics";
import { Tr2RenderBatch, TriRenderBatchAreaBlock, TriRenderBatchAreaBlocksWithSharedMaterial } from "../batch/TriRenderBatch/index.js";
import { ITr2DebugRenderer2 } from "../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../blue/interfaces/Tr2DebugObjectReference.js";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import { RealizeBatchGeometry } from "./TriGeometryResAllocations.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../context/Tr2RenderContext.js";
import { TrinityTelemetryCategory } from "../../../global/statistics/trinityTelemetryCategory.js";

const FLT_MAX = 3.4028234663852886e38;

/**
 * Carbon AxisAlignedBox::IsInitialized (math/include/AxisAlignedBox_inline.h:43-46): the box differs from the
 * default one, whose corners are FLT_MAX and -FLT_MAX.
 *
 * @param {{ min: vec3, max: vec3 }} box The box.
 * @returns {boolean} Whether it is initialized.
 */
function IsInitialized(box)
{
  const min = box.min, max = box.max;
  return min[0] !== FLT_MAX || min[1] !== FLT_MAX || min[2] !== FLT_MAX
    || max[0] !== -FLT_MAX || max[1] !== -FLT_MAX || max[2] !== -FLT_MAX;
}


/**
 * Base mesh: owns one mesh-area list per batch type and turns the displayed
 * areas into GPU-free render batches and shadow area blocks.
 */
@be.define({
  name: "Tr2MeshBase",
  // Tr2MeshBase.h:24-25: the C++ base list, in Carbon's order.
  inherit: [ IListNotify ],
  // Tr2MeshBase_Blue.cpp:11-37, in Carbon's order.
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE ],
    [ be.ATTR, "meshIndex", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "opaqueAreas", be.READ | be.PERSIST ],
    [ be.ATTR, "decalAreas", be.READ | be.PERSIST ],
    [ be.ATTR, "depthAreas", be.READ | be.PERSIST ],
    [ be.ATTR, "transparentAreas", be.READ | be.PERSIST ],
    [ be.ATTR, "additiveAreas", be.READ | be.PERSIST ],
    [ be.ATTR, "pickableAreas", be.READ | be.PERSIST ],
    [ be.ATTR, "mirrorAreas", be.READ | be.PERSIST ],
    [ be.ATTR, "decalNormalAreas", be.READ | be.PERSIST ],
    [ be.ATTR, "depthNormalAreas", be.READ | be.PERSIST ],
    [ be.ATTR, "opaquePrepassAreas", be.READ | be.PERSIST ],
    [ be.ATTR, "decalPrepassAreas", be.READ | be.PERSIST ],
    [ be.ATTR, "geometryEraserAreas", be.READ | be.PERSIST ],
    [ be.ATTR, "distortionAreas", be.READ | be.PERSIST ],
    [ be.ATTR, "maxVertexScale", be.READ | be.PERSIST ],
    [ be.ATTR, "maxVertexDisplacement", be.READ | be.PERSIST ],
    [ be.ATTR, "rotatesVertices", be.READ | be.PERSIST ],
    [ be.METHOD, "GetGeometryResPath", be.WRAP ],
    [ be.METHOD, "GetAllAreas", be.WRAP ],
    [ be.METHOD, "GetMaterialBoundsAdjustment", be.WRAP ],
    [ be.METHOD, "SetMaterialBoundsAdjustment", be.WRAP ]
  ]
})

export class Tr2MeshBase extends IListNotify
{
  /** Scratch: the batch GetBatches builds each area's in before Commit copies it. */
  static scratch = {
    batch_0: new Tr2RenderBatch(),
    box_0: { min: vec3.create(), max: vec3.create() },
    box3_0: box3.create(),
    adjustment_0: new Tr2MaterialBoundsAdjustment()
  };

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_display (bool) [READWRITE] */
  @type.boolean
  display = true;


  /** m_meshIndex (int32_t) [READWRITE, PERSIST, NOTIFY] */
  @type.int32
  meshIndex = 0;

  /**
   * m_jointMappingAnimRig: for each of the mesh's joint bindings, its bone index in the bound rig.
   *
   * @carbon
   */
  _jointMappingAnimRig = null;

  /** m_pBoneList: the bone list the mesh was last bound to. */
  _boneList = null;

  /**
   * m_renderRig: the skeleton the mesh was last bound against.
   *
   * @carbon
   */
  _renderRig = null;

  /**
   * m_numBones
   *
   * @carbon
   */
  _numBones = 0;

  /**
   * m_forcedRebind
   *
   * @carbon
   */
  _forcedRebind = false;

  /**
   * m_areaLookupArray (PTr2MeshAreaVector*[TRIBATCHTYPE_COUNT_OF_BATCH_TYPES]): each TriBatchType's area list, filled
   * once by the constructor (Tr2MeshBase.cpp:43-61).
   *
   * @type {Array<BlueList>}
   * @carbon
   */
  _areaLookupArray = [];

  /** m_opaqueAreas (PTr2MeshAreaVector) [READ, PERSIST] */
  @type.list("Tr2MeshArea")
  opaqueAreas = new BlueList();

  /** m_decalAreas (PTr2MeshAreaVector) [READ, PERSIST] */
  @type.list("Tr2MeshArea")
  decalAreas = new BlueList();

  /** m_depthAreas (PTr2MeshAreaVector) [READ, PERSIST] */
  @type.list("Tr2MeshArea")
  depthAreas = new BlueList();

  /** m_transparentAreas (PTr2MeshAreaVector) [READ, PERSIST] */
  @type.list("Tr2MeshArea")
  transparentAreas = new BlueList();

  /** m_additiveAreas (PTr2MeshAreaVector) [READ, PERSIST] */
  @type.list("Tr2MeshArea")
  additiveAreas = new BlueList();

  /** m_pickableAreas (PTr2MeshAreaVector) [READ, PERSIST] */
  @type.list("Tr2MeshArea")
  pickableAreas = new BlueList();

  /** m_mirrorAreas (PTr2MeshAreaVector) [READ, PERSIST] */
  @type.list("Tr2MeshArea")
  mirrorAreas = new BlueList();

  /** m_decalNormalAreas (PTr2MeshAreaVector) [READ, PERSIST] */
  @type.list("Tr2MeshArea")
  decalNormalAreas = new BlueList();

  /** m_depthNormalAreas (PTr2MeshAreaVector) [READ, PERSIST] */
  @type.list("Tr2MeshArea")
  depthNormalAreas = new BlueList();

  /** m_opaquePrepassAreas (PTr2MeshAreaVector) [READ, PERSIST] */
  @type.list("Tr2MeshArea")
  opaquePrepassAreas = new BlueList();

  /** m_decalPrepassAreas (PTr2MeshAreaVector) [READ, PERSIST] */
  @type.list("Tr2MeshArea")
  decalPrepassAreas = new BlueList();

  /** m_geometryEraserAreas (PTr2MeshAreaVector) [READ, PERSIST] */
  @type.list("Tr2MeshArea")
  geometryEraserAreas = new BlueList();

  /** m_distortionAreas (PTr2MeshAreaVector) [READ, PERSIST] */
  @type.list("Tr2MeshArea")
  distortionAreas = new BlueList();

  // Carbon routes TRIBATCHTYPE_FLARE but does not expose this list to Blue, so
  // this list is typed without being read or persisted: the type declaration is
  // what makes its areas reachable to graph traversal, independent of edit.

  /** @carbon */
  @type.list("Tr2MeshArea")
  flareAreas = new BlueList();

  /** m_boundsAdjustment.maxLocalScale (float) [READ, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Bounds"
  })
  maxVertexScale = 1;

  /** m_boundsAdjustment.maxLocalDisplacement (float) [READ, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Bounds"
  })
  maxVertexDisplacement = 0;

  /** m_boundsAdjustment.rotatesVertices (bool) [READ, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Bounds"
  })
  rotatesVertices = false;

  /**
   * m_cachedBounds (CcpMath::AxisAlignedBox, Tr2MeshBase.h:137): the geometry's box under the bounds adjustment,
   * kept by CacheBounds; Carbon's default box until the geometry arrives.
   */
  _cachedBounds = {
    min: vec3.fromValues(FLT_MAX, FLT_MAX, FLT_MAX),
    max: vec3.fromValues(-FLT_MAX, -FLT_MAX, -FLT_MAX)
  };

  /**
   * Installs the twelve native area-list observers (Tr2MeshBase.cpp:31-42) and fills the area lookup array
   * (cpp:43-61).
   *
   * Each observed area list gets this mesh as its notify target.
   */
  constructor()
  {
    super();
    for (const property of Tr2MeshBase._observedAreaProperties) this[property].SetNotify(this);

    // _areaProperties is in TriBatchType order, so entry i is m_areaLookupArray[i].
    const properties = Tr2MeshBase._areaProperties;
    for (let i = 0; i < properties.length; i++) this._areaLookupArray[i] = this[properties[i]];
  }

  /**
   * Detaches this mesh from its retained areas and owned list observers.
   * Carbon: ~Tr2MeshBase (trinity/trinity/Tr2MeshBase.cpp:65-74).
   * @adapted Membership checks permit repeated teardown and non-notifying JS list population without weakening RemoveOwnerMesh.
   * @adapted Explicit observer detach replaces BlueList member destruction (blueexposure/include/BlueListUtil.h:198-204); contents remain intact.
   * @returns {void}
   */
  _Destructor()
  {
    for (const property of Tr2MeshBase._areaProperties)
    {
      const areas = this[property];
      for (const area of areas)
      {
        if (area.GetOwnerMeshes().includes(this)) area.RemoveOwnerMesh(this);
      }
      areas.SetNotify(null);
    }
  }

  /**
   * Whether this mesh participates in rendering.
   *
   * @returns {boolean} The display flag.
   * @implemented
   * @carbon
   */
  GetDisplay()
  {
    return this.display;
  }

  /**
   * Index of this mesh inside its geometry resource.
   *
   * @returns {number} The mesh index.
   * @implemented
   * @carbon
   */
  GetMeshIndex()
  {
    return this.meshIndex;
  }

  /**
   * Carbon Tr2MeshBase::FindJoint (Tr2MeshBase.cpp:120-133): the index of name in the first numBones of boneList.
   *
   * @implemented
   * @param {string[]|null} boneList
   * @param {number} numBones
   * @param {string|null} name
   * @returns {number} the index, or 0xffffffff when absent
   * @carbon
   */
  FindJoint(boneList, numBones, name)
  {
    if (boneList && name)
    {
      for (let ix = 0; ix < numBones; ++ix)
      {
        if (name === boneList[ix])
        {
          return ix;
        }
      }
    }
    return 0xffffffff;
  }

  /**
   * Carbon Tr2MeshBase::BindToRig (Tr2MeshBase.cpp:135-216): maps each of the mesh's joint bindings to its bone in
   * boneList; a joint the rig lacks falls back through its render-rig parents until one is found. Every area then
   * shares the mapping and its joint count.
   *
   * @adapted the mesh's m_jointBindings are the mesh record's jointBindings and renderRig is the geometry's
   *   TriGeometryResSkeletonData. Carbon's CCP_LOGWARN on an unknown joint is not reproduced.
   * @param {string[]} boneList - the animation rig's bone names
   * @param {number} numBones
   * @param {TriGeometryResSkeletonData} renderRig - the geometry resource's skeleton
   * @param {boolean} [forceRebind]
   * @returns {boolean} false while the geometry is not prepared
   * @carbon
   */
  BindToRig(boneList, numBones, renderRig, forceRebind = false)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2Mesh::BindToRig");
    try
    {
      forceRebind ||= this._forcedRebind;
      this._forcedRebind = false;

      const geometry = this.GetGeometryResource();
      if (!geometry || !geometry.IsPrepared())
      {
        return false;
      }

      if (this._boneList === boneList && this._renderRig === renderRig && this._numBones === numBones && !forceRebind)
      {
        return true;
      }

      const meshData = geometry.GetMeshData(this.meshIndex);
      if (!meshData)
      {
        // resource is prepared but mesh doesn't exist, this can happen for ragdoll dummy boxshapes.
        // don't trigger continuous rebindings, return true.
        return true;
      }

      const bindings = meshData.jointBindings;
      const n = bindings.length;
      this._jointMappingAnimRig = new Uint32Array(n); // alloc: the binding table the areas share until the next bind

      for (let j = 0; j < n; ++j)
      {
        let name = bindings[j].name;

        this._jointMappingAnimRig[j] = this.FindJoint(boneList, numBones, name);

        while (this._jointMappingAnimRig[j] === 0xffffffff)
        {
          const renderIndex = renderRig.FindJoint(name);
          if (renderIndex === 0xffffffff)
          {
            break;
          }
          const parentIndex = renderRig.joints[renderIndex].parentJoint;
          if (parentIndex === 0xffffffff)
          {
            break;
          }
          const parentName = renderRig.joints[parentIndex].name;
          this._jointMappingAnimRig[j] = this.FindJoint(boneList, numBones, parentName);
          name = parentName;
        }
      }

      for (const property of Tr2MeshBase._areaProperties)
      {
        for (const area of this[property])
        {
          area.SetJointMappingAnimRig(this._jointMappingAnimRig);
          area.SetJointCount(n);
        }
      }

      // set this so we only do this once!
      this._boneList = boneList;
      this._renderRig = renderRig;
      this._numBones = numBones;

      return true;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon Tr2MeshBase::GetBounds (Tr2MeshBase.cpp:218-282). With bone transforms, the box around every joint
   * binding's oriented box under its bone, grown by the weighted morph-target deformation; a mesh bound to a rig
   * (BindToRig) uses its own binding table in place of meshBindingIndices and boneCount ("for old character stuff").
   * Otherwise, and when no binding applies, the geometry's box. Both then take Carbon's AdjustBounds: the
   * material-driven local scale, displacement and vertex-rotation expansion.
   *
   * @adapted the box is written into out, and null answers Carbon's default box. Bone transforms are mat4s whose memory matches Carbon's row-vector Matrix, so rows 0-2 are elements 0-2, 4-6
   *   and 8-10 and the translation is 12-14. The mesh record's jointBindings carry the joint OBB
   *   (TriJointBinding m_obbMin/m_obbMax). Morph growth reads the LOD's morphTargetDeformationAmounts, which Carbon fills at load
   *   (TriGeometryRes.cpp:2134, 2293) and our decoders do not yet produce. A joint BindToRig left unbound adds nothing
   *   to the box, where Carbon reads boneTransforms[-1] (Carbon bug, see _GetSkinnedBounds).
   * @param {mat4[]|null} [boneTransforms]
   * @param {ArrayLike<number>|null} [meshBindingIndices] - each binding's index into boneTransforms
   * @param {number} [boneCount]
   * @param {{ index: number, weight: number }[]|null} [morphTargets]
   * @param {number} [morphTargetsCount]
   * @param {{ min: vec3, max: vec3 }} out Receives the box, Carbon's by-value AxisAlignedBox.
   * @returns {{ min: vec3, max: vec3 }|null} `out`, or null when the mesh has no box.
   * @carbon
   */
  GetBounds(boneTransforms, meshBindingIndices, boneCount, morphTargets, morphTargetsCount, out)
  {
    const min = out.min;
    const max = out.max;

    if (boneTransforms)
    {
      const geometry = this.GetGeometryResource();
      if (geometry && this._GetSkinnedBounds(geometry, boneTransforms, meshBindingIndices, boneCount, morphTargets, morphTargetsCount, min, max))
      {
        this._AdjustBounds(min, max);
        return out;
      }
    }

    const cached = this._cachedBounds;
    if (!IsInitialized(cached)) return null;
    vec3.copy(min, cached.min);
    vec3.copy(max, cached.max);
    return out;
  }

  /**
   * Carbon Tr2MeshBase::CacheBounds (Tr2MeshBase.cpp:312-322): keeps the geometry's box under the bounds adjustment
   * for GetBounds, or Carbon's default box when there is no geometry or box.
   *
   * @returns {void}
   * @carbon
   */
  CacheBounds()
  {
    const cached = this._cachedBounds;
    const geometry = this.GetGeometryResource();
    if (!geometry || !geometry.GetBoundingBox(this.meshIndex, cached.min, cached.max))
    {
      vec3.set(cached.min, FLT_MAX, FLT_MAX, FLT_MAX);
      vec3.set(cached.max, -FLT_MAX, -FLT_MAX, -FLT_MAX);
      return;
    }

    this._AdjustBounds(cached.min, cached.max);
  }

  /**
   * m_boundsAdjustment.AdjustBounds (Tr2MeshBase.cpp:272, 321): the ported Tr2MaterialBoundsAdjustment applied to the
   * box, in place.
   *
   * @adapted m_boundsAdjustment is held as the mesh's three fields, so a scratch adjustment carries them, and the box
   *   passes through a box3
   * @param {vec3} min The box's minimum, adjusted in place.
   * @param {vec3} max The box's maximum, adjusted in place.
   * @returns {void}
   */
  _AdjustBounds(min, max)
  {
    const adjustment_0 = Tr2MeshBase.scratch.adjustment_0;
    adjustment_0.maxLocalScale = this.maxVertexScale;
    adjustment_0.maxLocalDisplacement = this.maxVertexDisplacement;
    adjustment_0.rotatesVertices = this.rotatesVertices;

    const box3_0 = Tr2MeshBase.scratch.box3_0;
    box3.set(box3_0, min[0], min[1], min[2], max[0], max[1], max[2]);
    adjustment_0.AdjustBounds(box3_0, box3_0);
    vec3.set(min, box3_0[0], box3_0[1], box3_0[2]);
    vec3.set(max, box3_0[3], box3_0[4], box3_0[5]);
  }

  /**
   * The bone branch of Carbon's GetBounds (Tr2MeshBase.cpp:220-276), written into min and max.
   *
   * @adapted Carbon bug (cpp:231,240): an unbound joint reads boneTransforms[-1], undefined behaviour JS cannot copy.
   *   BindToRig leaves 0xffffffff for a joint whose render-rig chain never reaches the animation rig
   *   (Tr2MeshBase.cpp:172-195); Carbon casts the mapping to int32_t, so that binding reads boneTransforms[-1].
   *   Here that binding contributes nothing to the box; when no binding contributes, the caller falls back to the
   *   geometry's box, since Carbon has no defined result to copy.
   * @param {TriGeometryRes} geometry The geometry resource holding the mesh's joint bindings.
   * @param {Array<mat4>} boneTransforms The bone transforms, indexed through `meshBindingIndices`.
   * @param {Array<number>} meshBindingIndices For each joint, its bone index; replaced by the area joint mapping when one is set.
   * @param {number} boneCount How many joints to read; replaced by the joint mapping's length when one is set.
   * @param {Array<{index: number, weight: number}>} morphTargets The active morph targets.
   * @param {number} morphTargetsCount How many entries of `morphTargets` to read.
   * @param {vec3} min Receives the minimum corner.
   * @param {vec3} max Receives the maximum corner.
   * @returns {boolean} false when the mesh has no binding data, no bones or no bound joint, so the caller falls back
   *   to the box
   */
  _GetSkinnedBounds(geometry, boneTransforms, meshBindingIndices, boneCount, morphTargets, morphTargetsCount, min, max)
  {
    const meshData = geometry.GetMeshData(this.meshIndex);

    if (this._jointMappingAnimRig && this._jointMappingAnimRig.length)
    {
      // for old character stuff
      boneCount = this._jointMappingAnimRig.length;
      meshBindingIndices = this._jointMappingAnimRig;
    }

    if (!meshData || boneCount <= 0)
    {
      return false;
    }

    vec3.set(min, Infinity, Infinity, Infinity);
    vec3.set(max, -Infinity, -Infinity, -Infinity);
    let bound = false;
    for (let i = 0; i < boneCount; ++i)
    {
      // Carbon bug: an unbound joint (0xffffffff) reads boneTransforms[-1] (cpp:240); it adds nothing here.
      if (meshBindingIndices[i] === 0xffffffff)
      {
        continue;
      }
      bound = true;
      const joint = meshData.jointBindings[i];
      const m = boneTransforms[meshBindingIndices[i]];

      for (let axis = 0; axis < 3; ++axis)
      {
        // Row r of Carbon's Matrix is elements 4r..4r+2; the translation is 12..14.
        let low = m[12 + axis];
        let high = m[12 + axis];
        for (let row = 0; row < 3; ++row)
        {
          const fromMin = m[4 * row + axis] * joint.obbMin[row];
          const fromMax = m[4 * row + axis] * joint.obbMax[row];
          low += Math.min(fromMin, fromMax);
          high += Math.max(fromMin, fromMax);
        }
        min[axis] = Math.min(min[axis], low);
        max[axis] = Math.max(max[axis], high);
      }
    }

    if (!bound)
    {
      return false;
    }

    let morphDeformation = 0;
    if (morphTargetsCount)
    {
      const lod = geometry.GetMeshLod__LodIndex(this.meshIndex, 0);
      for (let i = 0; i < morphTargetsCount; i++)
      {
        const morph = morphTargets[i];
        morphDeformation += lod.morphTargetDeformationAmounts[morph.index] * morph.weight;
      }
    }
    min[0] -= morphDeformation; min[1] -= morphDeformation; min[2] -= morphDeformation;
    max[0] += morphDeformation; max[1] += morphDeformation; max[2] += morphDeformation;
    return true;
  }

  /**
   * Writes the adjusted mesh bounds into caller-owned minimum and maximum vectors.
   *
   * @param {vec3} min Receives the minimum corner.
   * @param {vec3} max Receives the maximum corner.
   * @returns {boolean} False when the mesh has no bounds.
   * @implemented
   * @carbon
   */
  GetBoundingBox(min, max)
  {
    const bounds = this.GetBounds(null, null, 0, null, 0, Tr2MeshBase.scratch.box_0);
    if (!bounds) return false;
    vec3.copy(min, bounds.min);
    vec3.copy(max, bounds.max);
    return true;
  }

  /**
   * The geometry this mesh draws from.
   *
   * Carbon declares this method pure virtual (`Tr2MeshBase.h:69`). The base throws
   * when the subclass omits the implementation. Returning null would let
   * a subclass that forgot it draw nothing, silently.
   *
   * @abstract
   * @returns {object} The geometry resource.
   * @carbon
   */
  @be.abstract
  GetGeometryResource()
  {
  }

  /**
   * The live area list for a TriBatchType (Tr2MeshBase.cpp:442-457). Tr2Mesh maps it as GetAreas through a Python
   * wrapper that takes the batch type and returns the list (Tr2Mesh_Blue.cpp:26-52); JS returns the list directly.
   *
   * @param {number} areaType The `TriBatchType`.
   * @returns {BlueList} The live area list.
   * @implemented
   * @carbon
   */
  GetAreas(areaType)
  {
    return this._areaLookupArray[areaType];
  }

  /**
   * Carbon OnListModified (Tr2MeshBase.cpp:76-118), one behaviour across all
   * twelve area lists it installs itself on (cpp:31-42): an area records the mesh
   * that took it, and forgets it when removed. LOADFINISHED and UNLOADSTART do
   * the same for every area at once, which is what a read and a teardown
   * produce.
   * Carbon declaration: Tr2MeshBase::OnListModified (trinity/trinity/Tr2MeshBase.h:83).
   *
   * @param {number} event The `BLUELISTEVENT` value.
   * @param {number} [_key=0] The changed entry's key; ignored.
   * @param {number} [_key2=0] The second key; ignored.
   * @param {*} [value=null] The inserted or removed entry.
   * @param {Array|null} [list=null] The list that changed; only the mesh's own area lists are handled.
   * @implemented
   * @carbon
   */
  OnListModified(event, _key = 0, _key2 = 0, value = null, list = null)
  {
    // Which list, not merely whether it is one: a mesh has other array fields,
    // and Carbon reaches this only from the twelve it installed itself on
    // (cpp:31-42).
    if (!this._IsAreaList(list)) return;

    // Carbon's arms are guarded by BlueCastPtr to Tr2MeshAreaPtr - a real cast,
    // so a non-area entry is skipped rather than assumed to answer.
    switch (event & BLUELISTEVENT.BELIST_EVENTMASK)
    {
      case BLUELISTEVENT.BELIST_INSERTED:
      {
        const area = BeClasses.DynamicCast(value, Tr2MeshArea);
        if (area !== null) area.AddOwnerMesh(this);
        break;
      }
      case BLUELISTEVENT.BELIST_REMOVED:
      {
        const area = BeClasses.DynamicCast(value, Tr2MeshArea);
        if (area !== null) area.RemoveOwnerMesh(this);
        break;
      }
      case BLUELISTEVENT.BELIST_LOADFINISHED:
        for (const item of list)
        {
          const area = BeClasses.DynamicCast(item, Tr2MeshArea);
          if (area !== null) area.AddOwnerMesh(this);
        }
        break;
      case BLUELISTEVENT.BELIST_UNLOADSTART:
        for (const item of list)
        {
          const area = BeClasses.DynamicCast(item, Tr2MeshArea);
          if (area !== null) area.RemoveOwnerMesh(this);
        }
        break;
      default:
        break;
    }
  }

  /**
   * Whether a list is one of the twelve area lists this mesh observes.
   *
   * @param {*} list The list to test.
   * @returns {boolean} True when it is one of this mesh's observed area lists.
   */
  _IsAreaList(list)
  {
    if (!Array.isArray(list)) return false;
    return Tr2MeshBase._observedAreaProperties.some(property => this[property] === list);
  }

  /**
   * Appends an area to the list for a batch type; returns false when that type
   * has no list. The area's record of this mesh is the INSERTED arm's.
   *
   * @param {number} areaType The `TriBatchType`.
   * @param {Tr2MeshArea} area The area to append.
   * @returns {boolean} False when the type has no list, otherwise what the list's `Append` returns.
   * @implemented
   */
  AddArea(areaType, area)
  {
    const property = Number.isInteger(areaType) ? Tr2MeshBase._areaProperties[areaType] : null;
    if (!property) return false;
    return this[property].Append(area);
  }

  /**
   * Removes an area from the list for a batch type; the area forgets this mesh
   * in the REMOVED arm.
   *
   * @param {number} areaType The `TriBatchType`.
   * @param {Tr2MeshArea} area The area to remove.
   * @returns {boolean} False when the type has no list or the area is not in it, otherwise what the list's `Remove` returns.
   * @implemented
   */
  RemoveArea(areaType, area)
  {
    const property = Number.isInteger(areaType) ? Tr2MeshBase._areaProperties[areaType] : null;
    if (!property) return false;
    const key = this[property].FindKey(area);
    return key >= 0 && this[property].Remove(key);
  }

  /**
   * Carbon Tr2MeshBase::GetDebugOptions (Tr2MeshBase.cpp:540-543).
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */
  GetDebugOptions(options)
  {
    options.add("Mesh Bounds");
  }

  /**
   * Carbon Tr2MeshBase::RenderDebugInfo (Tr2MeshBase.cpp:545-552; defaults
   * Tr2MeshBase.h:91): under "Mesh Bounds", the mesh bounds for the given
   * skinning state as a wireframe box under worldTransform, coloured
   * Tr2DebugColor( 0xffaa8800, 0x22aa8800 ).
   *
   * @adapted Carbon's GetBounds always returns a box; ours returns null when
   *   the mesh has no geometry resource or the geometry has no bounding box for
   *   this mesh (see GetBounds), and then nothing is drawn.
   * @param {mat4} worldTransform
   * @param {ITr2DebugRenderer2} renderer
   * @param {mat4[]|null} [boneTransforms]
   * @param {ArrayLike<number>|null} [meshBindingIndices]
   * @param {number} [boneCount]
   * @param {{ index: number, weight: number }[]|null} [morphTargets]
   * @param {number} [morphTargetsCount]
   * @carbon
   */
  RenderDebugInfo(worldTransform, renderer, boneTransforms = null, meshBindingIndices = null, boneCount = 0, morphTargets = null, morphTargetsCount = 0)
  {
    if (renderer.HasOption(this, "Mesh Bounds"))
    {
      const bounds = this.GetBounds(boneTransforms, meshBindingIndices, boneCount, morphTargets, morphTargetsCount, Tr2MeshBase.scratch.box_0);
      if (bounds === null)
      {
        return;
      }

      renderer.DrawBox__Transform(
        Tr2DebugObjectReference.create__Object(this),
        worldTransform,
        bounds.min,
        bounds.max,
        ITr2DebugRenderer2.Effect.Wireframe,
        Tr2DebugColor.create__Uint32ZFail(0xffaa8800, 0x22aa8800));
    }
  }

  /**
   * Every area of every batch type, in batch-type order, as one newly allocated
   * array.
   *
   * @returns {Array<Tr2MeshArea>} The areas.
   * @implemented
   */
  GetAllAreas()
  {
    return Tr2MeshBase._areaProperties.flatMap(property => this[property]);
  }

  /**
   * Carbon Tr2MeshBase::UseWithScreenSize (Tr2MeshBase.cpp:578-600): reports the
   * on-screen size this mesh is being drawn at to every area material, so the
   * texture streamer can request a matching mip level. The LOD the size resolves
   * to supplies the uv densities the material needs to turn a pixel size into a
   * texture resolution.
   *
   * Callers pass a screen size already scaled by the LOD factor
   * (EveSpaceObject2, EveTransform, EveChildMesh, BehaviorGroup).
   *
   * @param {number} screenSize The on-screen size, already scaled by the LOD factor.
   * @param {number} worldRadius The mesh's world-space radius, passed to each material.
   * @implemented
   * @carbon
   */
  UseWithScreenSize(screenSize, worldRadius)
  {
    const geometry = this.GetGeometryResource();
    if (!geometry) return;

    const lod = geometry.GetMeshLod__ScreenSize(this.meshIndex, screenSize);
    if (!lod) return;

    const lookup = this._areaLookupArray;
    for (let i = 0; i < lookup.length; i++)
    {
      const areas = lookup[i];
      for (let j = 0; j < areas.length; j++)
      {
        const material = areas[j] ? areas[j].GetMaterialInterface() : null;
        if (material) material.UsedWithScreenSize(screenSize, worldRadius, lod.uvDensities);
      }
    }
  }

  /**
   * Sets a shader option on every non-null area material.
   * Source: trinity/trinity/Tr2MeshBase.cpp:521-538
   *
   * @adapted returns whether any material was updated; Carbon returns void.
   * @param {string} name The shader option name.
   * @param {string} value The option value.
   * @returns {boolean} True when at least one material was updated.
   * @carbon
   */
  SetShaderOption(name, value)
  {
    let updated = false;
    for (const area of this.GetAllAreas())
    {
      const material = area.GetMaterialInterface();
      if (!material) continue;
      material.SetOption(name, value);
      updated = true;
    }
    return updated;
  }

  /**
   * The vertex-displacement bounds adjustment consumers apply to this mesh: max
   * local scale, max local displacement and whether the material rotates
   * vertices.
   *
   * @returns {{maxLocalScale: number, maxLocalDisplacement: number, rotatesVertices: boolean}} The adjustment.
   * @adapted JavaScript has no value structs: m_boundsAdjustment is held as the fields maxVertexScale,
   *   maxVertexDisplacement and rotatesVertices, and a new plain object of the three is answered
   */
  GetMaterialBoundsAdjustment()
  {
    return {
      maxLocalScale: this.maxVertexScale,
      maxLocalDisplacement: this.maxVertexDisplacement,
      rotatesVertices: this.rotatesVertices
    };
  }

  /**
   * Carbon Tr2MeshBase::SetMaterialBoundsAdjustment (cpp:572-576): stores the bounds adjustment and caches the
   * bounds under it.
   *
   * @param {{maxLocalScale: number, maxLocalDisplacement: number, rotatesVertices: boolean}} adjustment The adjustment.
   * @returns {void}
   */
  SetMaterialBoundsAdjustment(adjustment)
  {
    this.maxVertexScale = adjustment.maxLocalScale;
    this.maxVertexDisplacement = adjustment.maxLocalDisplacement;
    this.rotatesVertices = adjustment.rotatesVertices;
    this.CacheBounds();
  }

  /**
   * Carbon Tr2MeshBase::GetGeometryResPath (Tr2MeshBase.cpp:425-434): the path of the geometry resource in use,
   * which may be the low-detail stand-in, or "" without one.
   *
   * @returns {string} The selected resource's path, or "" without one.
   * @implemented
   */
  GetGeometryResPath()
  {
    const currentRes = this.GetGeometryResource();
    if (!currentRes)
    {
      return "";
    }
    return currentRes.GetPath();
  }

  // Emits one batch per displayed area into the accumulator. `areas` may be a
  // TriBatchType (resolved via GetAreas) or an already-resolved area list, so the
  // scene collector can drive a mesh directly and a transform can pass a
  // pre-fetched vector (Carbon Tr2Transform::GetBatches passes GetAreas(type)).
  // Returns whether any batch was committed (JS addition; Carbon returns void).

  /**
   * Emits one batch per displayed area into the accumulator, where areas may be
   * a TriBatchType or an already-resolved area list, so a scene collector or a
   * transform can drive the mesh directly; returns whether any batch was
   * committed (a JS addition, Carbon returns void).
   *
   * @adapted Emits descriptor batches; resolving geometry buffers and final draw args at dispatch is not ported yet.
   *   Carbon declaration: Tr2MeshBase::GetBatches (trinity/trinity/Tr2MeshBase.h:33).
   * @param {ITriRenderBatchAccumulator} accumulator The accumulator that receives the batches.
   * @param {number|Array<Tr2MeshArea>} areas A `TriBatchType`, or an area list.
   * @param {Tr2PerObjectData|null} perObjectData The per-object data the batches use.
   * @param {number} [screenSize=Infinity] The screen size the LOD is chosen for.
   * @param {boolean} [reverseWinding=false] Whether to flip each area's winding.
   * @returns {boolean} Whether any batch was committed.
   * @carbon
   */
  GetBatches(accumulator, areas, perObjectData, screenSize = Infinity, reverseWinding = false)
  {
    if (this.display === false) return false;

    const areaList = Array.isArray(areas) ? areas : this.GetAreas(areas);
    if (!areaList) return false;

    let committed = false;
    const geometry = this.GetGeometryResource();

    // Carbon resolves the LOD once for the whole area list from the caller's
    // screen size (Tr2MeshBase.cpp:381) and passes it to every area. A resource
    // that cannot select a LOD yet yields null, and the batch then carries its
    // geometry-source descriptor with no draw arguments.
    const lod = geometry ? geometry.GetMeshLod__ScreenSize(this.meshIndex, screenSize) : null;

    // The batch is built in one the mesh reuses: Commit copies it, as Carbon's copies its by-value batch.
    const batch_0 = Tr2MeshBase.scratch.batch_0;
    for (let index = 0; index < areaList.length; index++)
    {
      const area = areaList[index];
      const batch = this.CreateGeometryBatch(geometry, area, perObjectData, reverseWinding, lod, batch_0);
      if (batch)
      {
        // Only GetBatches sets the picking data (Tr2MeshBase.cpp:414).
        batch.SetPickingData__MeshArea(this.meshIndex, area.GetIndex());
        committed = accumulator.Commit(batch) || committed;
      }
    }
    return committed;
  }

  /**
   * Builds one batch for a mesh area (Tr2MeshBase.cpp:341-382): the area's effect, the LOD's vertex and index
   * allocations and the area's draw; null for a hidden or material-less area or one with no primitives, where Carbon
   * returns an invalid batch.
   *
   * @adapted the LOD's allocations are made at its first batch, through the main-thread context, where Carbon makes
   *   them at load; the batch also records its geometry source, for the wireframe draw
   * @param {TriGeometryRes|null} geometry The geometry resource.
   * @param {Tr2MeshArea} area The area to draw.
   * @param {Tr2PerObjectData|null} perObjectData The per-object data the batch uses.
   * @param {boolean} [reverseWinding=false] Whether to flip the area's winding.
   * @param {object|null} [lod=null] The LOD resolved for the draw, or null.
   * @param {Tr2RenderBatch} [out] Receives the batch, Carbon's by-value result (Tr2MeshBase.cpp:341): reset and filled,
   *   so a caller that commits it at once can pass one it reuses; a new one when omitted.
   * @returns {Tr2RenderBatch|null} The batch, or null when the area is hidden, has no good material, or yields no draw.
   */
  CreateGeometryBatch(geometry, area, perObjectData, reverseWinding = false, lod = null, out = new Tr2RenderBatch())
  {
    if (!area || area.GetDisplay() === false) return null;

    const effect = area.GetMaterialInterface();
    if (!effect) return null;
    // Ours: asking renews the effect's resources and pulls its shader rebuild
    // (Tr2Effect.IsGood). Carbon reaches the same skip
    // through the batch's null shader below. One area whose effect is not good
    // is skipped; the mesh's other areas still draw.
    if (!effect.IsGood()) return null;

    // Carbon XORs the area's authored winding with the caller's request
    // (Tr2MeshBase.cpp:373); it is not a property of the area alone. The
    // EveSpaceObject2 path always passes false, but EveChildMesh and the
    // reflection reason pass a live value.
    const reversed = area.GetReversed() !== reverseWinding;

    const batch = out.Copy(Tr2RenderBatch.DEFAULT);
    batch.SetMaterial(effect);
    if (!batch.IsValid()) return null;

    // The geometry and the draw (Tr2MeshBase.cpp:356-382). An area with no primitives or no valid index range gets
    // no batch: an index past the LOD's areas, as a hidden area_min_hull authors with 999, or a count of 0.
    batch.SetGeometrySource(geometry, this.meshIndex, area.GetIndex(), area.GetCount(), reversed, lod);
    if (!RealizeBatchGeometry(batch, Tr2RenderContext_GetMainThreadRenderContext())) return null;

    batch.SetPerObjectData(perObjectData ?? null);
    return batch;
  }

  // Appends one (startIndex, count) block per area of the requested type.
  // Carbon deliberately skips non-shadow-casting OPAQUE areas here too (overlay
  // rendering over e.g. scaffolding build effects causes problems).

  /**
   * Appends one clamped (startIndex, count) block per area of the requested type
   * to the caller's collector, skipping non-shadow-casting OPAQUE areas as
   * Carbon does because overlay rendering over build effects misbehaves.
   *
   * @param {Array<TriRenderBatchAreaBlock>} collector The blocks to append to.
   * @param {number} areaType The `TriBatchType`.
   * @returns {Array<TriRenderBatchAreaBlock>} `collector`.
   * @implemented
   * @carbon
   */
  CollectAreaBlocks(collector, areaType)
  {
    const areas = this.GetAreas(areaType);
    if (!areas) return collector;

    for (const area of areas)
    {
      if (areaType === TriBatchType.TRIBATCHTYPE_OPAQUE && !area.IsCastingShadows()) continue;
      collector.push(new TriRenderBatchAreaBlock(
        Math.max(0, area.GetIndex()), Math.max(0, area.GetCount())));
    }
    return collector;
  }

  // Appends blocks grouped by shared area material (the shadow path). Skips
  // non-shadow-casting OPAQUE and DECAL areas. Faithfully does NOT clamp
  // negative index/count (Carbon asymmetry with CollectAreaBlocks).

  /**
   * Appends blocks grouped by shared area material for the shadow path, skipping
   * non-shadow-casting OPAQUE and DECAL areas, and faithfully reproduces
   * Carbon's asymmetry by not clamping negative index or count.
   *
   * @adapted Material grouping uses reference identity in place of Carbon's effect hash values.
   * @param {Array<TriRenderBatchAreaBlocksWithSharedMaterial>} collectors The material groups to append to.
   * @param {number} areaType The `TriBatchType`.
   * @returns {Array<TriRenderBatchAreaBlocksWithSharedMaterial>} `collectors`.
   * @carbon
   */
  CollectAreaBlocksWithSharedMaterials(collectors, areaType)
  {
    const areas = this.GetAreas(areaType);
    if (!areas) return collectors;

    for (const area of areas)
    {
      if (areaType === TriBatchType.TRIBATCHTYPE_OPAQUE && !area.IsCastingShadows()) continue;
      if (areaType === TriBatchType.TRIBATCHTYPE_DECAL && !area.IsCastingShadows()) continue;

      const material = area.GetMaterialInterface();
      let entry = collectors.find(candidate => candidate.shaderMaterial === material);
      if (!entry)
      {
        entry = new TriRenderBatchAreaBlocksWithSharedMaterial();
        entry.shaderMaterial = material;
        collectors.push(entry);
      }
      entry.areaBlockVector.push(new TriRenderBatchAreaBlock(area.GetIndex(), area.GetCount()));
    }
    return collectors;
  }

  static _observedAreaProperties = Object.freeze([
    "opaqueAreas", "decalAreas", "depthAreas", "transparentAreas", "additiveAreas",
    "pickableAreas", "mirrorAreas", "depthNormalAreas", "opaquePrepassAreas",
    "decalPrepassAreas", "geometryEraserAreas", "distortionAreas"
  ]);

  static _areaProperties = Object.freeze([
    "opaqueAreas",
    "decalAreas",
    "transparentAreas",
    "depthAreas",
    "additiveAreas",
    "pickableAreas",
    "mirrorAreas",
    "decalNormalAreas",
    "depthNormalAreas",
    "opaquePrepassAreas",
    "decalPrepassAreas",
    "geometryEraserAreas",
    "flareAreas",
    "distortionAreas"
  ]);
}

