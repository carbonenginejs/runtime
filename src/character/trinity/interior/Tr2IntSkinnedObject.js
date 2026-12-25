import { exposure as be } from "#be";
import { IBluePlacementObserver } from "#blue/interfaces/IBluePlacementObserver";
import { ITr2Interior } from "./ITr2Interior.js";
import { ITr2InteriorDynamic } from "./ITr2InteriorDynamic.js";
import { ITr2Pickable } from "../../../trinity/core/ITr2Pickable.js";
import { ITr2BoundingBox } from "../../../trinity/core/ITr2BoundingBox.js";
// Source: trinity/trinity/Interior/Tr2IntSkinnedObject.h
import { type } from "#schema";
import { CcpTime, IInitialize, INotify } from "#blue";
import { Tr2SkinnedObject } from "../trinityCore/Tr2SkinnedObject.js";
import { Tr2PerObjectDataSkinned, TR2_MAX_BONES_PER_MESHAREA } from "../trinityCore/Tr2PerObjectDataSkinned.js";
import { Tr2PerAreaDataSkinned } from "../trinityCore/Tr2PerAreaDataSkinned.js";
import { Tr2ClothingActor } from "../trinityCore/Tr2ClothingActor.js";
import { Tr2Renderer } from "../../../trinity/core/Tr2Renderer.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../../trinity/core/context/Tr2RenderContext.js";
import { CreateLodAllocations } from "../../../trinity/core/mesh/TriGeometryResAllocations.js";
import { Tr2VariableStore } from "../../../trinity/core/variable/Tr2VariableStore.js";
import { TriVariableContentType } from "../../../trinity/generated/trinityCore/enums.js";
import { Tr2InteriorLightSet } from "./Tr2InteriorLightSet.js";
import { Tr2PickType } from "#consts/graphics/tr2PickType";
import { TriBatchType } from "#consts/graphics";
import { quat } from "#math/quat";
import { vec4 } from "#math/vec4";
import { vec3 } from "#math/vec3";
import { mat4 } from "#math/mat4";
import { Tr2RenderBatch } from "../../../trinity/core/batch/TriRenderBatch/Tr2RenderBatch.js";
import { box3 } from "#math/box3";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../global/statistics/trinityTelemetryCategory.js";

/** Carbon's 3.14159265f literal in UpdatePlacement (Tr2IntSkinnedObject.cpp:475-479), as a float. */
const PI_F = Math.fround(3.14159265);

/**
 * Interior skinned-object specialization carrying bounds, depth, and
 * variable-store metadata.
 */
@be.define({
  name: "Tr2IntSkinnedObject",
  // Tr2IntSkinnedObject.h:25-30: the C++ base list, in Carbon's order.
  inherit: [ ITr2InteriorDynamic, IInitialize, Tr2SkinnedObject, ITr2Pickable, IBluePlacementObserver, ITr2BoundingBox ],
  interfaces: [ ITr2InteriorDynamic, ITr2Interior, IInitialize, ITr2Pickable, ITr2BoundingBox, INotify, IBluePlacementObserver ],
  members: [
    [ be.PROP_RO, "boundingSphereCenter" ],
    [ be.ATTR_INDEX, "boundingSphereRadius", be.READ, 3, "boundingSphere" ],
    [ be.ATTR, "variableStore", be.READ ],
    [ be.ATTR, "depthOffset", be.READWRITE | be.PERSIST ],
    // Tr2IntSkinnedObject_Blue.cpp:29 at trinity 40395591~1; current Carbon dropped it.
    [ be.ATTR, "probeOffset", be.READWRITE | be.PERSIST ]
  ],
  chainTo: Tr2SkinnedObject
})
// Tr2IntSkinnedObject_Blue.cpp:12-19 (the interfaces), in Carbon's order.
export class Tr2IntSkinnedObject extends Tr2SkinnedObject
{

  /**
   * m_boundingSphere (Vector4, protected): the bounding sphere, centre in xyz and radius in w. The radius is exposed as its
   * element 3 (Tr2IntSkinnedObject_Blue.cpp:26); the centre through boundingSphereCenter.
   */
  @type.vec4
  boundingSphere = vec4.create();

  /** A view onto boundingSphere's xyz, made once; the sphere is written in place and never replaced. */
  _boundingSphereCenter = this.boundingSphere.subarray(0, 3);

  /**
   * The bounding sphere's centre: the first three floats of boundingSphere.
   *
   * @adapted Stands in for Carbon's MAPFLOATARRAYSIZE( "boundingSphereCenter", m_boundingSphere, ..., 3 )
   *   (Tr2IntSkinnedObject_Blue.cpp:23) as a read-only property over the same floats.
   * @returns {Float32Array} The live view.
   */
  @type.vec3
  get boundingSphereCenter()
  {
    return this._boundingSphereCenter;
  }

  /**
   * m_probeOffset (Vector3) [READWRITE, PERSIST]: offset for the SH probe position, in world space, zero by default.
   * Carbon (Incarna, trinity 40395591~1): Tr2IntSkinnedObject::m_probeOffset (Interior/Tr2IntSkinnedObject.h:169-170,
   * Interior/Tr2IntSkinnedObject.cpp:32). Current Carbon dropped it; only GetShProbePosition reads it, and nothing calls that now.
   */
  @type.vec3
  probeOffset = vec3.create();

  /** m_depthOffset (float) [READWRITE, PERSIST] */
  @type.float32
  depthOffset = 0;

  /** m_variableStore (Tr2VariableStorePtr) [READ] */
  @type.object.ref("Tr2VariableStore")
  variableStore = null;

  /** Ours: each drawn area's data, by area, kept from commit to commit (`GetBatches`). */
  _areaData = new WeakMap();

  /**
   * m_isDirty (bool): whether it moved, entered the scene or changed its explicit bounds since its interior scene
   * last tested it against the cells (Interior/Tr2IntSkinnedObject.h:121 at trinity 24d033fa~1); true when made
   * (cpp:24). Current Carbon dropped it.
   *
   * @implemented
   * @carbon
   */
  _isDirty = true;

  /**
   * m_currentPosition (Vector3): the last position SetPosition applied (Tr2IntSkinnedObject.h:116).
   *
   * @implemented
   * @carbon
   */
  _currentPosition = vec3.fromValues(0, 0, 0);

  /**
   * m_currentScaling (Vector3): the last scaling SetScaling applied (Tr2IntSkinnedObject.h:117).
   *
   * @implemented
   * @carbon
   */
  _currentScaling = vec3.fromValues(1, 1, 1);

  /**
   * m_currentRotation (Quaternion): the last rotation SetRotation applied (Tr2IntSkinnedObject.h:118).
   *
   * @implemented
   * @carbon
   */
  _currentRotation = quat.fromValues(0, 0, 0, 1);

  /**
   * m_positionSet (bool) (Tr2IntSkinnedObject.h:119).
   *
   * @implemented
   * @carbon
   */
  _positionSet = false;

  /**
   * m_scalingSet (bool) (Tr2IntSkinnedObject.h:120).
   *
   * @implemented
   * @carbon
   */
  _scalingSet = false;

  /**
   * m_rotationSet (bool) (Tr2IntSkinnedObject.h:121).
   *
   * @implemented
   * @carbon
   */
  _rotationSet = false;

  /**
   * m_isInApexScene (bool) (Tr2IntSkinnedObject.h:124).
   *
   * @implemented
   * @carbon
   */
  _isInApexScene = false;

  /**
   * m_lightSet (Tr2InteriorLightSet): the lights on this avatar (Tr2IntSkinnedObject.h:114).
   *
   * @implemented
   * @carbon
   */
  _lightSet = new Tr2InteriorLightSet();

  /**
   * m_cellReflectionMaps[2] (TriTextureResPtr): the current and previous per-cell reflection maps (Tr2IntSkinnedObject.h:132).
   *
   * @implemented
   * @carbon
   */
  _cellReflectionMaps = [ null, null ];

  /**
   * m_cellReflectionTime (float): seconds since the last per-cell reflection map change (Tr2IntSkinnedObject.h:134).
   *
   * @implemented
   * @carbon
   */
  _cellReflectionTime = 0;

  /**
   * m_SHMatrixRed, m_SHMatrixGreen, m_SHMatrixBlue (Matrix, Interior/Tr2IntSkinnedObject.h:128-130 at trinity
   * 40395591a~1): the SH matrices its interior's probes blend for it, one per channel.
   */
  _SHMatrixRed = mat4.create();
  _SHMatrixGreen = mat4.create();
  _SHMatrixBlue = mat4.create();

  /**
   * m_previousUpdateTime (Be::Time): the time of the previous PostPhysicsUpdate, in Blue ticks (Tr2IntSkinnedObject.h:136).
   *
   * @implemented
   * @carbon
   */
  _previousUpdateTime = 0;

  /**
   * Carbon: Tr2IntSkinnedObject::Tr2IntSkinnedObject (Tr2IntSkinnedObject.cpp:17-40).
   * Creates the local variable store, parents it to the global store, and registers the
   * three per-cell reflection variables.
   *
   * Adapted: the registrations state their TriVariableContentType, as
   * Tr2VariableStore.RegisterVariableInternal requires (C++ deduces it from the argument
   * type). The wodIntSkinnedObjectsAlive statistic is not ported.
   */
  constructor()
  {
    super();
    this.variableStore = new Tr2VariableStore();
    this.variableStore.SetParentVariableStore(Tr2VariableStore.globalStore());
    this.variableStore.RegisterVariableInternal("CellReflectionMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, null);
    this.variableStore.RegisterVariableInternal("CellReflection2ndMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, null);
    this.variableStore.RegisterVariableInternal("CellReflectionInterpolation", TriVariableContentType.TRIVARIABLE_FLOAT, 0);
  }

  /**
   * The sort key `GetBatches` gives an object's transparent batches (Tr2IntSkinnedObject.cpp:205-218): the centre of its
   * local bounding box placed at `transform`, its distance from the view plus its depth offset over the frustum radius,
   * clamped to 0..1, computed in float as Carbon does.
   *
   * Ours: that step of GetBatches as a static, so a holder that draws the object at its own composed transform
   * (`CjsSpaceInteriorDynamicRenderable`) gives the same key.
   * @param {Tr2IntSkinnedObject} object The object.
   * @param {mat4} transform The transform its box is placed at.
   * @returns {number} The key.
   */
  static transparentDepth(object, transform)
  {
    const scratch = Tr2IntSkinnedObject.scratch, vec3_0 = scratch.vec3_0, vec3_1 = scratch.vec3_1;
    vec3.set(vec3_0, 0, 0, 0);
    vec3.set(vec3_1, 0, 0, 0);
    object.GetLocalBoundingBox(vec3_0, vec3_1);
    vec3.add(vec3_0, vec3_0, vec3_1);
    vec3.scale(vec3_0, vec3_0, 0.5);
    vec3.transformMat4(vec3_0, vec3_0, transform);
    vec3.subtract(vec3_0, vec3_0, Tr2Renderer.GetViewPosition());

    // Vector3_inline.h:163-177: scalar float Dot then float sqrt, before
    // depthOffset is added. Rounding only the final ratio changes sort keys.
    const f32 = Math.fround;
    const lengthSquared = f32(f32(f32(vec3_0[0] * vec3_0[0]) + f32(vec3_0[1] * vec3_0[1])) + f32(vec3_0[2] * vec3_0[2]));
    const distance = f32(Math.sqrt(lengthSquared));
    const z = Math.min(Math.max(f32(f32(distance + object.depthOffset) / Tr2Renderer.GetFrustumRadius()), 0), 1);
    return f32(f32(0xfffffff) * f32(1 - z)) >>> 0;
  }

  /**
   * Scratch for transform decompositions, bounds, probe positions and cell intersection queries.
   *
   * @adapted Reuses vectors, quaternions and a matrix in place of Carbon's stack temporaries.
   */
  static scratch = { vec3_0: vec3.create(), vec3_1: vec3.create(), vec3_2: vec3.create(), vec3_3: vec3.create(), vec3_4: vec3.create(), quat_0: quat.create(), quat_1: quat.create(), mat4_0: mat4.create(), batch_0: new Tr2RenderBatch() };

  /**
   * Carbon GetPerObjectData (h:75, cpp:184-191): display-gated local lighting.
   *
   * @implemented
   * @param {ITriRenderBatchAccumulator} accumulator The batch accumulator the data is leased from.
   * @returns {Tr2PerObjectDataSkinned|null} The object's skinned data, lit by its own light set and placed by its
   *   skinning transform; null without a visual model or while not displayed.
   * @carbon
   */
  GetPerObjectData(accumulator)
  {
    return this.visualModel && this.DoDisplay()
      ? this.GetPerObjectDataGpuSkinning(accumulator, this._lightSet, this.GetSkinningTransform())
      : null;
  }

  /**
   * Carbon per-instance override (h:56-59, cpp:387-398), independent of display.
   *
   * @implemented
   * @param {ITriRenderBatchAccumulator} accumulator The batch accumulator the data is leased from.
   * @param {Tr2InteriorLightSet|null} lightSet The lights illuminating this instance.
   * @param {mat4} objectToWorldMatrix The transform that places this instance in world space.
   * @returns {Tr2PerObjectDataSkinned|null} The instance's skinned data; null without a visual model.
   * @carbon
   */
  GetPerObjectDataWithPerInstanceLighting(accumulator, lightSet, objectToWorldMatrix)
  {
    return this.visualModel ? this.GetPerObjectDataGpuSkinning(accumulator, lightSet, objectToWorldMatrix) : null;
  }

  /**
   * Carbon GetPerObjectDataGpuSkinning (h:126-129, cpp:315-349).
   *
   * @adapted the existing per-object allocator leases the uploadable RawData,
   *   removing the native stack-struct memcpy. Explicit zeroing preserves memset,
   *   including unused light slots and non-identity unused spotlight matrices.
   * @param {ITriRenderBatchAccumulator} accumulator The batch accumulator the data is leased from.
   * @param {Tr2InteriorLightSet|null} lightSet The lights whose records fill the pixel data; null leaves them zero.
   * @param {mat4} objectToWorldMatrix The world matrix the data carries.
   * @returns {Tr2PerObjectDataSkinned} The leased data: the skinning palette, the world matrix, an identity mirror
   *   matrix and the pixel data.
   * @carbon
   */
  GetPerObjectDataGpuSkinning(accumulator, lightSet, objectToWorldMatrix)
  {
    this.UpdatePerObjectData();
    const data = Tr2PerObjectDataSkinned.alloc(accumulator, "Tr2InteriorPerObjectPSData");
    data.SetSkinningMatrices(this.skinningMatrixCount, this.GetSkinningMatrices());
    data.SetWorldMatrix(objectToWorldMatrix);
    const scratch = Tr2IntSkinnedObject.scratch, mat4_0 = scratch.mat4_0;
    mat4.identity(mat4_0);
    data.SetMirrorMatrix(mat4_0);
    data.ps.GetData().fill(0);
    if (lightSet) lightSet.PopulateLightData(data.ps);
    return data;
  }

  /**
   * Carbon GetBatches (h:76, cpp:195-313), including interior transparent depth.
   *
   * @adapted uses the shared lazy geometry allocator, and keeps one area data
   *   object per area, filled again at every commit, in place of Carbon's
   *   per-commit accumulator allocation (cpp:266): an interior scene's passes
   *   each gather, draw and clear before the next gathers, so no batch reads an
   *   area's data after a later commit. Scratch bounds start at zero rather
   *   than retaining a previous object's data if a producer has no valid bounds.
   *   Each area's data also copies the object's user data, as Carbon's objectId
   *   picking revision did (92483097^, cpp:272): our objectId picking reads it
   *   (Tr2RenderContext.eveSpacePickingFramework), so without it every skinned
   *   object picked as candidate 0.
   * @param {ITriRenderBatchAccumulator} batches The accumulator the batches are committed to.
   * @param {number} batchType The `TriBatchType` whose areas are drawn.
   * @param {Tr2PerObjectDataSkinned} perObjectData The object's per-object data, which each area's data refers to.
   * @param {number} _reason The render reason; unused, as in Carbon.
   * @returns {void}
   * @carbon
   */
  GetBatches(batches, batchType, perObjectData, _reason)
  {
    if (!this.DoDisplay()) return;
    const depth = batchType === TriBatchType.TRIBATCHTYPE_TRANSPARENT
      ? Tr2IntSkinnedObject.transparentDepth(this, this.transform) : 0xffffffff;

    // Tr2IntSkinnedObject.cpp:238-247 at trinity dbc510a98~1: the garments' batches, the decal pre-pass list
    // included, at the object's transparent depth.
    if (this.lod.IsSimulatingCloth(Tr2SkinnedObject.maxClothLod)
      && (batchType === TriBatchType.TRIBATCHTYPE_DECAL
        || batchType === TriBatchType.TRIBATCHTYPE_DECAL_PREPASS
        || batchType === TriBatchType.TRIBATCHTYPE_TRANSPARENT
        || batchType === TriBatchType.TRIBATCHTYPE_DEPTHNORMAL
        || batchType === TriBatchType.TRIBATCHTYPE_DEPTH))
    {
      Tr2ClothingActor.gatherBatches(this.clothMeshes, batches, batchType, perObjectData, depth);
    }
    // Indexed loops: a for...of over a BlueList allocates an iterator.
    const meshes = this.visualModel.GetMeshes();
    for (let meshIndexInModel = 0; meshIndexInModel < meshes.length; meshIndexInModel++)
    {
      const mesh = meshes[meshIndexInModel];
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
        const area = areas[areaIndex];
        if (!area.GetDisplay() || !area.GetMaterialInterface()) continue;
        const count = area.GetJointCount();
        if (count > TR2_MAX_BONES_PER_MESHAREA) continue;
        let data = this._areaData.get(area);
        if (data === undefined) this._areaData.set(area, data = new Tr2PerAreaDataSkinned());
        data.SetPickingPointer(perObjectData.GetPickingPointer());
        data.SetUserData(perObjectData.GetUserData());
        const mapping = area.GetJointMappingAnimRig();
        if (this.visualModel.GetSkeleton() !== null && mapping !== null)
        {
          // Each joint's GetSkinningMatrix (cpp:288-292), copied by offset from where Tr2PerObjectDataSkinned reads it.
          // Ours: an unbound joint takes the identity, where Carbon reads outside the palette (Tr2PerObjectData.cpp:141-144).
          const palette = perObjectData.GetSkinningMatrices();
          data.SetJointCount(count);
          for (let joint = 0; joint < count; joint++)
          {
            const rig = mapping[joint];
            data.SetJointTransform(joint, Tr2PerObjectDataSkinned.skinningMatrixSource(palette, rig), Tr2PerObjectDataSkinned.skinningMatrixOffset(rig));
          }
        }
        else
        {
          // The packed identity Carbon builds as idMatrix (cpp:297-304).
          data.SetJointCount(TR2_MAX_BONES_PER_MESHAREA);
          for (let joint = 0; joint < TR2_MAX_BONES_PER_MESHAREA; joint++) data.SetJointTransform(joint, Tr2PerObjectDataSkinned.unboundJoint, 0);
        }
        data.SetPerObjectData(perObjectData);
        // A scratch batch: the accumulator's Commit copies it.
        const batch = mesh.CreateGeometryBatch(geometry, area, data, false, lod, Tr2IntSkinnedObject.scratch.batch_0);
        if (batch)
        {
          batch.depth = depth;
          batches.Commit(batch);
        }
      }
    }
  }

  /**
   * Carbon IInitialize hook populates the owner's LOD proxies.
   *
   * @adapted JS exposes the native protected LOD member as lod; the owner model accessors
   *   alias its proxy storage.
   * @returns {boolean} Always true.
   * @carbon
   */
  Initialize()
  {
    this.lod.PopulateLods();
    return true;
  }

  /**
   * Carbon OnModified (Tr2IntSkinnedObject.cpp:57-66): Tr2SkinnedObject's first; a change it does not take goes to
   * the LOD helper. Every change is accepted.
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @param {string} propertyName The modified member, by exposed name.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(propertyName)
  {
    if (super._OnNotifyMember(propertyName)) return true;

    this.lod.OnModified(propertyName);
    return true;
  }

  /**
   * Carbon: Tr2IntSkinnedObject::PrePhysicsUpdate (Tr2IntSkinnedObject.cpp:68-71): the base's.
   *
   * @implemented
   * @param {number} time Blue time in ticks.
   * @returns {void}
   * @carbon
   */
  PrePhysicsUpdate(time)
  {
    super.PrePhysicsUpdate(time);
  }

  /**
   * Carbon: Tr2IntSkinnedObject::PostPhysicsUpdate (Tr2IntSkinnedObject.cpp:73-82): the base's, then republishes
   * the per-cell reflection maps into the local store and advances their blend by the time since the previous call.
   *
   * @implemented
   * @param {number} time Blue time in ticks.
   * @param {object|null} clothScene The interior scene's cloth scene, or null.
   * @returns {void}
   * @carbon
   */
  PostPhysicsUpdate(time, clothScene)
  {
    super.PostPhysicsUpdate(time, clothScene);

    const store = this.variableStore;
    store.RegisterVariableInternal("CellReflectionMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, this._cellReflectionMaps[0]);
    store.RegisterVariableInternal("CellReflection2ndMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, this._cellReflectionMaps[1]);
    this._cellReflectionTime += CcpTime.timeAsFloat(time - this._previousUpdateTime);
    store.RegisterVariableInternal("CellReflectionInterpolation", TriVariableContentType.TRIVARIABLE_FLOAT, this._cellReflectionTime);
    this._previousUpdateTime = time;
  }

  /**
   * Carbon: Tr2IntSkinnedObject::AddReflectionMap (Tr2IntSkinnedObject.cpp:90-116), protected.
   * Adds a per-cell reflection map to the current pair and restarts the transition.
   *
   * @implemented
   * @param {object|null} texture The per-cell reflection map; null is ignored.
   * @returns {void}
   * @carbon
   */
  _AddReflectionMap(texture)
  {
    const maps = this._cellReflectionMaps;

    if (texture === null)
    {
      return;
    }
    if (texture === maps[0] || texture === maps[1])
    {
      return;
    }

    if (maps[0] === null)
    {
      maps[0] = maps[1] = texture;
      this._cellReflectionTime = 0.0;
    }
    else if (maps[1] === null)
    {
      maps[1] = texture;
      this._cellReflectionTime = 0.0;
    }
    else
    {
      maps[0] = maps[1];
      maps[1] = texture;
      this._cellReflectionTime = 0.0;
    }
  }

  /**
   * Carbon: Tr2IntSkinnedObject::RemoveReflectionMap (Tr2IntSkinnedObject.cpp:124-136), protected.
   *
   * Quirk, reproduced: despite the name nothing is removed. When the texture is the second
   * map the pair is rotated (second takes the first, first takes the texture) and the
   * transition restarts (cpp:130-135).
   *
   * @implemented
   * @param {object|null} texture The per-cell reflection map; null is ignored.
   * @returns {void}
   * @carbon
   */
  _RemoveReflectionMap(texture)
  {
    const maps = this._cellReflectionMaps;

    if (texture === null)
    {
      return;
    }

    if (texture === maps[1])
    {
      maps[1] = maps[0];
      maps[0] = texture;
      this._cellReflectionTime = 0.0;
    }
  }

  /**
   * Carbon GetWorldBoundingBox (h:92, cpp:138-148), using all eight corners as
   * Utilities/BoundingBox.cpp:211-265 does. A single matrix has the same byte
   * layout in the row-vector donor and column-vector runtime convention.
   *
   * @implemented
   * @param {vec3} min Receives the world minimum.
   * @param {vec3} max Receives the world maximum.
   * @returns {boolean} Whether local bounds were available.
   * @carbon
   */
  GetWorldBoundingBox(min, max)
  {
    if (!this.GetLocalBoundingBox(min, max)) return false;

    box3.bounds.boundingBoxTransformCarbon(min, max, this.GetSkinningTransform());
    return true;
  }

  /**
   * Carbon (Incarna, trinity 24d033fa~1): Tr2IntSkinnedObject::IsDirty (Interior/Tr2IntSkinnedObject.h:87).
   * Current Carbon dropped it. Incarna's interior scene asked it before testing the object against its cells.
   *
   * @implemented
   * @returns {boolean} Whether it changed since its scene last cleared the flag.
   * @carbon
   */
  IsDirty()
  {
    return this._isDirty;
  }

  /**
   * Carbon (Incarna, trinity 24d033fa~1): Tr2IntSkinnedObject::SetDirtyFlag (Interior/Tr2IntSkinnedObject.h:88).
   * Current Carbon dropped it. Incarna's interior scene cleared it once the cells were tested and set it when they
   * changed.
   *
   * @implemented
   * @param {boolean} isDirty The flag.
   * @returns {void}
   * @carbon
   */
  SetDirtyFlag(isDirty)
  {
    this._isDirty = isDirty;
  }

  /**
   * Carbon (Incarna, trinity 24d033fa~1): Tr2IntSkinnedObject::ExplicitBoundsChanged
   * (Interior/Tr2IntSkinnedObject.cpp:678-681): marks it dirty. Current Carbon dropped it.
   *
   * @implemented
   * @protected
   * @returns {void}
   * @carbon
   */
  _ExplicitBoundsChanged()
  {
    this._isDirty = true;
  }

  /**
   * Carbon (Incarna, trinity 40395591a~1): Tr2IntSkinnedObject::GetRedLightProbeMatrix (Interior/Tr2IntSkinnedObject.h:43).
   * The red channel's SH matrix, its storage itself, which its space interior's probe blend writes
   * (`CjsSpaceInterior.UpdateSecondaryLighting`). Current Carbon dropped it.
   *
   * @implemented
   * @returns {mat4} The storage.
   * @carbon
   */
  GetRedLightProbeMatrix()
  {
    return this._SHMatrixRed;
  }

  /**
   * Carbon (Incarna, trinity 40395591a~1): Tr2IntSkinnedObject::GetGreenLightProbeMatrix (Interior/Tr2IntSkinnedObject.h:44).
   * The green channel's SH matrix, its storage itself, which its space interior's probe blend writes
   * (`CjsSpaceInterior.UpdateSecondaryLighting`). Current Carbon dropped it.
   *
   * @implemented
   * @returns {mat4} The storage.
   * @carbon
   */
  GetGreenLightProbeMatrix()
  {
    return this._SHMatrixGreen;
  }

  /**
   * Carbon (Incarna, trinity 40395591a~1): Tr2IntSkinnedObject::GetBlueLightProbeMatrix (Interior/Tr2IntSkinnedObject.h:45).
   * The blue channel's SH matrix, its storage itself, which its space interior's probe blend writes
   * (`CjsSpaceInterior.UpdateSecondaryLighting`). Current Carbon dropped it.
   *
   * @implemented
   * @returns {mat4} The storage.
   * @carbon
   */
  GetBlueLightProbeMatrix()
  {
    return this._SHMatrixBlue;
  }

  /**
   * Carbon (Incarna, trinity 24d033fa~1): inherited ITr2InteriorDynamic::IsStatic (Include/ITr2Interior.h:67-69).
   * The native interface default returns false. Current Carbon dropped it; nothing calls it now.
   *
   * @implemented
   * @returns {boolean} False.
   * @carbon
   * @delegates ITr2InteriorDynamic#IsStatic
   */
  IsStatic()
  {
    return ITr2InteriorDynamic.prototype.IsStatic.call(this);
  }

  /**
   * Carbon IsBoundingBoxReady (h:93, cpp:161-165): whether the local bounding box can be computed.
   *
   * @implemented
   * @returns {boolean} Whether the local box could be computed.
   * @carbon
   */
  IsBoundingBoxReady()
  {
    const { vec3_0, vec3_1 } = Tr2IntSkinnedObject.scratch;
    return this.GetLocalBoundingBox(vec3_0, vec3_1);
  }

  /**
   * Carbon (Incarna, trinity 40395591~1): Tr2IntSkinnedObject::GetShProbePosition (Interior/Tr2IntSkinnedObject.cpp:222-228),
   * ITr2InteriorDynamic. Writes the world box centre plus probeOffset. Current Carbon dropped it; nothing calls it now.
   *
   * Quirk (Interior/Tr2IntSkinnedObject.cpp:224-227 at trinity 40395591~1; Carbon known defect CE-300): the
   * world box's answer is ignored and the result is always true, so without local bounds the position comes from
   * boxes Carbon never wrote (uninitialised locals there, whatever the scratch slots last held here).
   *
   * @implemented
   * @param {vec3} position Receives the probe position.
   * @returns {boolean} Always true.
   * @carbon
   */
  GetShProbePosition(position)
  {
    const scratch = Tr2IntSkinnedObject.scratch, vec3_0 = scratch.vec3_0, vec3_1 = scratch.vec3_1;
    this.GetWorldBoundingBox(vec3_0, vec3_1);

    vec3.add(position, vec3_0, vec3_1);
    vec3.scale(position, position, 0.5);
    vec3.add(position, position, this.probeOffset);
    return true;
  }

  /**
   * Its garments enter the cloth scene, once; later calls do nothing. Carbon emptied the loop with APEX; this is its
   * body at trinity dbc510a98~1 (Tr2IntSkinnedObject.cpp:158-173).
   *
   * Carbon: Tr2IntSkinnedObject::AddToApexScene (trinity/trinity/Interior/Tr2IntSkinnedObject.cpp:167-173)
   *
   * @implemented
   * @param {object|null} clothScene The cloth scene.
   * @returns {void}
   * @carbon
   */
  AddToApexScene(clothScene)
  {
    if (!this._isInApexScene)
    {
      for (let i = 0; i < this.clothMeshes.length; i++)
      {
        this.clothMeshes[i].AddToApexScene(clothScene);
      }
      this._isInApexScene = true;
    }
  }

  /**
   * Its garments leave the cloth scene. Carbon never clears the membership flag, so a later AddToApexScene adds
   * nothing; a garment re-enters at its next update instead (`Tr2ClothingActor.UpdateState`). Carbon emptied the loop
   * with APEX; this is its body at trinity dbc510a98~1 (Tr2IntSkinnedObject.cpp:175-191).
   *
   * Carbon: Tr2IntSkinnedObject::RemoveFromApexScene (trinity/trinity/Interior/Tr2IntSkinnedObject.cpp:175-183)
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  RemoveFromApexScene()
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2IntSkinnedObject::RemoveFromApexScene");
    if (this._isInApexScene)
    {
      for (let i = 0; i < this.clothMeshes.length; i++)
      {
        this.clothMeshes[i].RemoveFromApexScene();
      }
    }
    TelemetryZone.end(zone);
  }

  /**
   * Carbon: ~Tr2IntSkinnedObject (trinity/trinity/Interior/Tr2IntSkinnedObject.cpp:42-48): RemoveFromApexScene.
   *
   * @adapted The wodIntSkinnedObjectsAlive stats counter is not kept.
   * @returns {void}
   */
  _Destructor()
  {
    this.RemoveFromApexScene();
  }

  /**
   * Carbon: Tr2IntSkinnedObject::AddToScene (Tr2IntSkinnedObject.cpp:365-375).
   *
   * Requires available bounds before adding the object to the physics scene.
   *
   * @implemented
   * @param {object|null} clothScene The interior scene's cloth scene.
   * @returns {boolean} Whether the object was ready to enter the scene.
   * @carbon
   */
  AddToScene(clothScene)
  {
    if (!this.IsBoundingBoxReady()) return false;

    this.AddToApexScene(clothScene);
    // Incarna also marked it dirty here (Interior/Tr2IntSkinnedObject.cpp:615 at trinity 24d033fa~1).
    this._isDirty = true;
    return true;
  }

  /**
   * Carbon: Tr2IntSkinnedObject::RemoveFromScene (Tr2IntSkinnedObject.cpp:378-382).
   * Leaves the physics scene.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  RemoveFromScene()
  {
    // Get out of the Apex scene
    this.RemoveFromApexScene();
  }

  /**
   * Carbon: Tr2IntSkinnedObject::GetID (Tr2IntSkinnedObject.h:80-83), ITr2Pickable.
   *
   * @implemented
   * @param {number} _areaId Unused.
   * @returns {Tr2IntSkinnedObject} This object (Carbon's GetRawRoot()).
   * @carbon
   */
  GetID(_areaId)
  {
    return this;
  }

  /**
   * Carbon: Tr2IntSkinnedObject::SetPosition (Tr2IntSkinnedObject.cpp:400-411).
   * Writes the translation row unless the same position was already applied.
   *
   * Quirk, reproduced: the comparison is against the last position SetPosition applied,
   * not against the transform, so a transform changed any other way does not make an equal
   * position write again.
   *
   * @implemented
   * @param {vec3} pos The position.
   * @returns {void}
   * @carbon
   */
  SetPosition(pos)
  {
    if (!vec3.exactEquals(this._currentPosition, pos) || !this._positionSet)
    {
      vec3.copy(this._currentPosition, pos);
      this._positionSet = true;

      this.transform[12] = pos[0];
      this.transform[13] = pos[1];
      this.transform[14] = pos[2];

      // Incarna also marked it dirty here (Interior/Tr2IntSkinnedObject.cpp:695 at trinity 24d033fa~1).
      this._isDirty = true;
    }
  }

  /**
   * Carbon: Tr2IntSkinnedObject::SetRotation (Tr2IntSkinnedObject.cpp:414-428).
   * Rebuilds the transform from its decomposed scale and translation and the new rotation,
   * unless the same rotation was already applied (the same last-applied comparison as
   * SetPosition).
   *
   * @implemented
   * @param {quat} rotQuat The rotation.
   * @returns {void}
   * @carbon
   */
  SetRotation(rotQuat)
  {
    if (!quat.exactEquals(this._currentRotation, rotQuat) || !this._rotationSet)
    {
      quat.copy(this._currentRotation, rotQuat);
      this._rotationSet = true;

      const { vec3_0, vec3_1, quat_0 } = Tr2IntSkinnedObject.scratch;
      mat4.decomposeCarbon(this.transform, quat_0, vec3_0, vec3_1);
      // Carbon TransformationMatrix( tmpScale, rotQuat, tmpTranslation ) on the shared byte layout.
      mat4.fromRotationTranslationScale(this.transform, rotQuat, vec3_0, vec3_1);

      // Incarna also marked it dirty here (Interior/Tr2IntSkinnedObject.cpp:714 at trinity 24d033fa~1).
      this._isDirty = true;
    }
  }

  /**
   * Carbon: Tr2IntSkinnedObject::SetScaling (Tr2IntSkinnedObject.cpp:431-445).
   * Rebuilds the transform from the new scale and its decomposed rotation and translation,
   * unless the same scaling was already applied (the same last-applied comparison as
   * SetPosition).
   *
   * @implemented
   * @param {vec3} scaleVec The scaling.
   * @returns {void}
   * @carbon
   */
  SetScaling(scaleVec)
  {
    if (!vec3.exactEquals(this._currentScaling, scaleVec) || !this._scalingSet)
    {
      vec3.copy(this._currentScaling, scaleVec);
      this._scalingSet = true;

      const { vec3_0, vec3_1, quat_0 } = Tr2IntSkinnedObject.scratch;
      mat4.decomposeCarbon(this.transform, quat_0, vec3_0, vec3_1);
      // Carbon TransformationMatrix( scaleVec, tmpRotation, tmpTranslation ) on the shared byte layout.
      mat4.fromRotationTranslationScale(this.transform, quat_0, vec3_0, scaleVec);

      // Incarna also marked it dirty here (Interior/Tr2IntSkinnedObject.cpp:733 at trinity 24d033fa~1).
      this._isDirty = true;
    }
  }

  /**
   * Carbon: Tr2IntSkinnedObject::UpdatePlacement (Tr2IntSkinnedObject.cpp:456-487),
   * IBluePlacementObserver.
   * Works back from a front vector to a yaw-only rotation and applies it with the position.
   *
   * Quirk, reproduced: "terrible workaround" in Carbon's own words (cpp:458). The yaw is
   * acos of front.z alone, mirrored for negative front.x, with pi added on top; the top
   * vector and a local up vector (cpp:481-482) are never used. Float arithmetic follows the
   * donor's float literals.
   *
   * @implemented
   * @param {vec3} front The front vector.
   * @param {vec3} _top Unused.
   * @param {vec3} pos The position.
   * @returns {void}
   * @carbon
   */
  UpdatePlacement(front, _top, pos)
  {
    // Terrible workaround since the UpdatePlacement takes in a position and a front vector.
    // We have to work out way back to a quaternion
    const x = front[0];
    let z = front[2];
    if (z >= 1.0)
    {
      z = 1.0;
    }
    else if (z <= -1.0)
    {
      z = -1.0;
    }

    let yaw = Math.fround(Math.acos(z));
    // This is actually two answers, we need to determine which side of the axis we're on.
    // Correct for the other half of the circle
    if (x < 0.0)
    {
      yaw = Math.fround(Math.fround(2 * PI_F) - yaw);
    }

    // OK, this should go away once our rotations are sorted out !!!!
    yaw = Math.fround(yaw + PI_F);

    const q = quat.fromYawPitchRollCarbon(Tr2IntSkinnedObject.scratch.quat_1, yaw, 0, 0);

    this.SetRotation(q);
    this.SetPosition(pos);
  }

  /**
   * Carbon: Tr2IntSkinnedObject::IsInFrustum (Tr2IntSkinnedObject.cpp:491-500), ITr2InteriorCullable.
   *
   * Tests the world box, writing the current transform only when a box exists.
   *
   * @implemented
   * @param {TriFrustum} frustum The frustum to test against.
   * @param {mat4} objectToWorld Receives the transform.
   * @returns {boolean} Whether the box is visible.
   * @carbon
   */
  IsInFrustum(frustum, objectToWorld)
  {
    const scratch = Tr2IntSkinnedObject.scratch, vec3_0 = scratch.vec3_0, vec3_1 = scratch.vec3_1;
    if (!this.GetWorldBoundingBox(vec3_0, vec3_1)) return false;

    mat4.copy(objectToWorld, this.transform);
    return frustum.IsBoxVisible__BoundsMinMax(vec3_0, vec3_1);
  }

  /**
   * Carbon: Tr2IntSkinnedObject::GetPickingBatches (Tr2IntSkinnedObject.cpp:502-517), ITr2Pickable.
   * Gathers native skinned area batches for each requested pick category.
   *
   * @implemented
   * @param {object} batches The batch accumulator.
   * @param {number} pickTypes A Tr2PickType bit mask.
   * @param {object} perObjectData The object's per-object data.
   * @returns {void}
   * @carbon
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

  /**
   * Carbon (Incarna, trinity 24d033fa~1): Tr2IntSkinnedObject::TestCellIntersectionAndAdd
   * (Interior/Tr2IntSkinnedObject.cpp:562-604), ITr2InteriorDynamic. Current Carbon dropped it; nothing calls it now.
   * Joins a cell the world box touches, or any unbounded cell, and takes its reflection map; otherwise leaves the cell
   * and hands its reflection map to RemoveReflectionMap. Returns false, changing nothing, while the cell's box or this
   * object's world box is not ready.
   *
   * @implemented
   * @param {Tr2InteriorCell|null} cell The cell to test.
   * @returns {boolean} Whether the object intersects the cell.
   * @carbon
   */
  TestCellIntersectionAndAdd(cell)
  {
    // Bail out if the cell is invalid
    if (cell === null)
    {
      // No cell, return no intersection
      return false;
    }

    // Get the cell's bounding box
    const scratch = Tr2IntSkinnedObject.scratch, vec3_0 = scratch.vec3_0, vec3_1 = scratch.vec3_1, vec3_3 = scratch.vec3_3, vec3_4 = scratch.vec3_4;
    if (!cell.IsUnbounded() && !cell.GetBoundingBox(vec3_3, vec3_4))
    {
      // Cell's bounding box not up-to-date, return false (no intersection)
      return false;
    }

    // Get our bounding box
    if (!this.GetWorldBoundingBox(vec3_0, vec3_1))
    {
      // Our bounding box is not ready, return false (no intersection)
      return false;
    }

    const intersects = cell.IsUnbounded() || cell.IntersectsAABB(vec3_0, vec3_1);

    // If we got an intersection, add to the cell
    if (intersects)
    {
      cell.AddDynamic(this);
      this._AddReflectionMap(cell.GetReflectionMap());
    }
    else
    {
      // Remove the dynamic from the cell's internal list
      cell.RemoveDynamic(this);
      this._RemoveReflectionMap(cell.GetReflectionMap());
    }

    // Return the result of the intersection test
    return intersects;
  }

  /**
   * Carbon (Incarna, trinity 24d033fa~1): Tr2IntSkinnedObject::IsShadowCaster (Interior/Tr2IntSkinnedObject.h:89),
   * ITr2InteriorDynamic. Current Carbon dropped it; nothing calls it now.
   *
   * @implemented
   * @returns {boolean} Always true.
   * @carbon
   */
  IsShadowCaster()
  {
    return true;
  }

  /**
   * Carbon override delegates LOD selection to Tr2SkinnedObject.
   *
   * @implemented
   * @param {TriFrustum|null} frustum The view frustum the level of detail is chosen for.
   * @returns {void}
   * @carbon
   */
  SetLOD(frustum)
  {
    return super.SetLOD(frustum);
  }

}

// Whole-scene submission and physics remain open beyond the direct batch path.
