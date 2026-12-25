import { IRoot } from "#exposure/IRoot";
import { exposure as be } from "#be";
import { ITr2DebugRenderable } from "../../../blue/interfaces/ITr2DebugRenderable.js";
import { ITr2DebugRenderer2 } from "../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../blue/interfaces/Tr2DebugObjectReference.js";
import { TriDebugFont } from "../../../trinity/core/TriDebugTextRenderer.js";
import { color } from "#math/color";
import { ITr2SkinnedObject } from "./ITr2SkinnedObject.js";
// Source: trinity/trinity/Tr2SkinnedObject.h
import { meta, type, SettingApplies, SettingCategory } from "#schema";
import { CcpTime, IsMatch, IListNotify, INotify } from "#blue";
import { BLUELISTEVENT } from "#consts/blue";
import { TriBatchType } from "#consts/graphics";
import { IWorldPosition } from "../../../trinity/core/IWorldPosition.js";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { CjsCharacterRigBinding } from "../../controls/CjsCharacterRigBinding.js";
import { Tr2SkinnedObjectLod } from "./Tr2SkinnedObjectLod.js";
import { Tr2ClothingActor } from "./Tr2ClothingActor.js";
import { Obb } from "../../../trinity/utilities/Obb.js";
import { ITr2Renderable } from "../../../trinity/core/ITr2Renderable.js";
import { BlueList } from "#blue";
import { TriCurveSet } from "../../../trinity/curves/TriCurveSet.js";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import * as CcpLog from "#logging";
import { TrinityTelemetryCategory } from "../../../global/statistics/trinityTelemetryCategory.js";
// The transform member is Carbon's PTriMatrix, whose class translates it on read and write.
import "./TriMatrix.js";

/**
 * Skinned character object managing whole-model LOD selection and an immediate
 * CPU skinning palette.
 *
 * No own teardown hook: Carbon's destructor (Tr2SkinnedObject.cpp:49-58) only deletes the rig mappings and
 * FreeSkinningMatrices' queues (cpp:696-712), which are GC-owned arrays here.
 *
 * @abstract
 */
@be.define({
  name: "Tr2SkinnedObject",
  abstract: true,
  // Tr2SkinnedObject.h:27-32: the C++ base list, in Carbon's order.
  inherit: [ ITr2Renderable, ITr2SkinnedObject, IWorldPosition, IListNotify, INotify, ITr2DebugRenderable ],
  interfaces: [ ITr2Renderable, IWorldPosition, IListNotify ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "skinningMatrixCount", be.READ ],
    [ be.ATTR, "renderRigBoneCount", be.READ ],
    [ be.ATTR, "curveSets", be.READ | be.PERSIST ],
    [ be.ATTR, "animationUpdater", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "worldTransformUpdater", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "visualModel", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "transform", be.READ | be.PERSIST ],
    [ be.ATTR, "clothMeshes", be.READWRITE | be.PERSIST ],
    [ be.PROP, "translation" ],
    [ be.PROP, "rotation" ],
    [ be.PROP, "scaling" ],
    [ be.ATTR, "estimatedPixelDiameter", be.READ ],
    [ be.PROP_RO, "currentLod" ],
    [ be.ATTR, "lowDetailModel", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "mediumDetailModel", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "highDetailModel", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "useDynamicBounds", be.READWRITE ],
    [ be.ATTR, "useExplicitBounds", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "explicitMinBounds", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "explicitMaxBounds", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "frameDelay", be.READ ],
    [ be.METHOD, "GetBoundingBoxInLocalSpace", be.WRAP ],
    [ be.METHOD, "ResetAnimationBindings", be.WRAP ],
    [ be.METHOD, "PrintAllBones", be.WRAP ],
    [ be.METHOD, "GetBoneIndex", be.WRAP ],
    [ be.METHOD, "GetSkeletonTag", be.WRAP ],
    [ be.METHOD, "GetBonePosition", be.WRAP ],
    [ be.ATTR, "updatePeriod", be.READWRITE ]
  ]
})
export class Tr2SkinnedObject extends IRoot
{
  /** Scratch for RenderDebugInfo, and for GetScaling's decomposition. */
  static scratch = { vec3_0: vec3.create(), vec3_1: vec3.create(), vec3_2: vec3.create(), vec3_3: vec3.create(), vec4_0: vec4.create(), quat_0: quat.create(), color_0: color.create() };

  /**
   * The highest LOD, inclusive, whose garments are simulated: Carbon's `maxClothLod` setting, `g_maxClothLod`
   * (Tr2SkinnedObject.cpp:19, :23 at trinity dbc510a98~1), removed with APEX in trinity dbc510a98.
   */
  @meta.setting({
    name: "maxClothLod",
    category: SettingCategory.CHARACTERS,
    applies: SettingApplies.ALWAYS
  })
  static maxClothLod = 0;

  /**
   * How far an object may move in one update, in metres, before its garments teleport to their skinned position:
   * Carbon's `clothTranslationResetThreshold` setting (Tr2SkinnedObject.cpp:20, :24 at trinity dbc510a98~1),
   * removed with APEX in trinity dbc510a98.
   */
  @meta.setting({
    name: "clothTranslationResetThreshold",
    category: SettingCategory.CHARACTERS,
    applies: SettingApplies.ALWAYS
  })
  static clothTranslationResetThreshold = 0.5;

  /**
   * How long an update may follow the last one, in seconds, before an object's garments teleport to their skinned
   * position: Carbon's `clothTimeDeltaResetThreshold` setting (Tr2SkinnedObject.cpp:21, :25 at trinity
   * dbc510a98~1), removed with APEX in trinity dbc510a98. `UpdateBones` never sees a delay (CE-392).
   */
  @meta.setting({
    name: "clothTimeDeltaResetThreshold",
    category: SettingCategory.CHARACTERS,
    applies: SettingApplies.ALWAYS
  })
  static clothTimeDeltaResetThreshold = 0.5;

  /**
   * Carbon's constructor body sets this object as its garments' list observer (Tr2SkinnedObject.cpp:73 at trinity
   * dbc510a98~1).
   */
  constructor()
  {
    super();
    this.clothMeshes.SetNotify(this);
  }

  /**
   * A garment taken out of `clothMeshes` leaves the cloth scene; when the list is emptied, every garment does.
   * Carbon emptied the body with APEX; this is its body at trinity dbc510a98~1 (Tr2SkinnedObject.cpp:865-893).
   *
   * Carbon: Tr2SkinnedObject::OnListModified (trinity/trinity/Tr2SkinnedObject.cpp:743-745)
   *
   * @implemented
   * @param {number} event A `BLUELISTEVENT` value.
   * @param {number} _key The index of the changed entry; unused.
   * @param {number} _key2 The second index of a swap or move; unused.
   * @param {Tr2ClothingActor|null} value The garment taken out.
   * @param {BlueList} _theList The list that changed; unused.
   * @carbon
   */
  OnListModified(event, _key, _key2, value, _theList)
  {
    switch (event)
    {
      case BLUELISTEVENT.BELIST_REMOVED:
        value.RemoveFromApexScene();
        break;

      case BLUELISTEVENT.BELIST_UNLOADSTART:
        for (let i = 0; i < this.clothMeshes.length; i++)
        {
          this.clothMeshes[i].RemoveFromApexScene();
        }
        break;
    }
  }

  /**
   * Native base has no transparent-sort offset.
   *
   * @implemented
   * @carbon
   */
  GetSortValue() { return 0; }

  /**
   * Native base supplies no per-object render data.
   *
   * @implemented
   * @param {ITriRenderBatchAccumulator} _accumulator The accumulator the data would be allocated from; unused.
   * @returns {null} Always null.
   * @carbon
   */
  GetPerObjectData(_accumulator) { return null; }

  /**
   * Carbon GetBatches (h:113, cpp:592-601): guarded delegation to the model, after the garments' batches for the decal,
   * transparent, depth-normal and depth lists while the LOD simulates cloth, as at trinity dbc510a98~1
   * (Tr2SkinnedObject.cpp:656-670), where Carbon also required APEX's module object, which is not ported.
   *
   * @implemented
   * @param {ITriRenderBatchAccumulator} batches The accumulator that receives the batches.
   * @param {number} batchType The `TriBatchType` to emit.
   * @param {Tr2PerObjectDataSkinned|null} perObjectData The object's skinned data; nothing is emitted without it.
   * @param {number} _reason The `Tr2RenderReason`; unused.
   * @carbon
   */
  GetBatches(batches, batchType, perObjectData, _reason)
  {
    if (this.DoDisplay()
      && this.lod.IsSimulatingCloth(Tr2SkinnedObject.maxClothLod)
      && (batchType === TriBatchType.TRIBATCHTYPE_DECAL
        || batchType === TriBatchType.TRIBATCHTYPE_TRANSPARENT
        || batchType === TriBatchType.TRIBATCHTYPE_DEPTHNORMAL
        || batchType === TriBatchType.TRIBATCHTYPE_DEPTH))
    {
      Tr2ClothingActor.gatherBatches(this.clothMeshes, batches, batchType, perObjectData, 0xffffffff);
    }

    if (this.visualModel && perObjectData && this.DoDisplay())
    {
      this.visualModel.GetBatches(batches, batchType, this.GetSkinningTransform(), perObjectData);
    }
  }

  /**
   * Native protected visibility hook (Tr2SkinnedObject.h:161-164).
   *
   * @implemented
   * @returns {boolean} The `display` member.
   * @carbon
   */
  DoDisplay()
  {
    return this.display;
  }

  /**
   * Carbon GetDebugOptions (h:52, cpp:483-493): names, transforms and bounds,
   * and the two bone options when the visual model has a skeleton.
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set the options are added to.
   * @returns {void}
   * @carbon
   */
  GetDebugOptions(options)
  {
    options.add("Names");
    options.add("Transforms");
    options.add("Bounds");
    if (this.visualModel && this.visualModel.GetSkeleton())
    {
      options.add("Bones");
      options.add("Bones Names");
    }
  }

  /**
   * Carbon RenderDebugInfo (h:53, cpp:495-588), drawn only while displayed:
   * - "Names": the name at the top centre of the local bounds (the position
   *   when there are none), in magenta;
   * - "Transforms": the transform's axes, lit;
   * - "Bounds": the local bounds under the transform as a wireframe box,
   *   orange for explicit bounds and yellow otherwise.
   *
   * @adapted "Bones" and "Bones Names" draw nothing. Carbon draws them from
   *   its per-frame queues of accumulated joint transforms and its anim-rig to
   *   render-rig mappings (h:190-201), and this port skins immediately without
   *   those queues (see GetSkinningTransform).
   * @param {ITr2DebugRenderer2} renderer The debug renderer drawing this frame; it decides which options are on.
   * @returns {void}
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    if (!this.DoDisplay()) return;
    const { vec3_0, vec3_1, vec3_2, color_0 } = Tr2SkinnedObject.scratch;
    const owner = Tr2DebugObjectReference.create__Object(this);
    if (renderer.HasOption(this, "Names"))
    {
      // GetPosition is the transform's translation row (h:62-65).
      vec3.set(vec3_2, this.transform[12], this.transform[13], this.transform[14]);
      if (this.GetLocalBoundingBox(vec3_0, vec3_1)) vec3.set(vec3_2, 0, vec3_1[1], 0);
      vec3.transformMat4(vec3_2, vec3_2, this.transform);
      renderer.DrawText(TriDebugFont.TRI_DBG_FONT_MEDIUM, vec3_2, color.fromARGB(color_0, 0xffff00ff), "%s", this.name);
    }
    if (renderer.HasOption(this, "Transforms"))
    {
      renderer.DrawAxis(owner, this.transform, ITr2DebugRenderer2.Effect.Lit);
    }
    if (renderer.HasOption(this, "Bounds") && this.GetLocalBoundingBox(vec3_0, vec3_1))
    {
      renderer.DrawBox__Transform(owner, this.transform, vec3_0, vec3_1, ITr2DebugRenderer2.Effect.Wireframe,
        Tr2DebugColor.create__Uint32(this.useExplicitBounds ? 0xffff8800 : 0xffffff00));
    }
  }

  /**
   * Carbon GetSkinningTransform (h:50, cpp:732-740).
   *
   * @adapted the existing immediate CPU skinning path has no delayed transform
   *   queue, so this returns the native empty-queue value, the current transform.
   * @returns {mat4} The object's own transform, not a copy.
   * @carbon
   */
  GetSkinningTransform()
  {
    return this.transform;
  }

  /**
   * Carbon's UpdatePerObjectData body is empty (h:150, cpp:612-614).
   *
   * @implemented
   * @carbon
   */
  UpdatePerObjectData()
  {
  }

  /**
   * Native dynamic bounds start unavailable (cpp:40-44); pose updates own validity.
   *
   * @carbon
   */
  _hasDynamicBounds = false;

  /**
   * m_minDynamicBounds, retained local-space bound.
   *
   * @carbon
   */
  _minDynamicBounds = vec3.create(); // alloc: retained native bound

  /**
   * m_maxDynamicBounds, retained local-space bound.
   *
   * @carbon
   */
  _maxDynamicBounds = vec3.create(); // alloc: retained native bound

  /**
   * Carbon GetLocalBoundingBox (h:74, cpp:616-638), preserving bounds precedence.
   *
   * @implemented
   * @param {vec3} min Receives the bounds' minimum corner.
   * @param {vec3} max Receives the bounds' maximum corner.
   * @returns {boolean} True when bounds were written: the explicit bounds, else the dynamic bounds, else the visual
   *   model's; false without a visual model or when its bounds are not ready.
   * @carbon
   */
  GetLocalBoundingBox(min, max)
  {
    if (this.useExplicitBounds)
    {
      vec3.copy(min, this.explicitMinBounds);
      vec3.copy(max, this.explicitMaxBounds);
      return true;
    }
    if (this.useDynamicBounds && this._hasDynamicBounds)
    {
      vec3.copy(min, this._minDynamicBounds);
      vec3.copy(max, this._maxDynamicBounds);
      return true;
    }
    return this.visualModel ? this.visualModel.GetBoundingBox(min, max) : false;
  }

  /**
   * Carbon GetClippedWorldBoundingObb (Tr2SkinnedObject.cpp:659-675): the local
   * bounding box in world space, tightened against the camera frustum.
   * Carbon's five output vectors become the returned Obb.
   *
   * @adapted returns the Obb, or null without local bounds, where Carbon fills five output vectors and returns a bool.
   * @param {mat4} localToWorld The skinning transform.
   * @param {TriFrustum|null} cameraFrustum Frustum to clip against, or null.
   * @returns {Obb|null} The box, or null without local bounds.
   * @carbon
   */
  GetClippedWorldBoundingObb(localToWorld, cameraFrustum)
  {
    const { vec3_0, vec3_1 } = Tr2SkinnedObject.boundsScratch;
    if (!this.GetLocalBoundingBox(vec3_0, vec3_1)) return null;
    const obb = new Obb();
    obb.CreateClippedWorldBoundingObb(vec3_0, vec3_1, localToWorld, cameraFrustum);
    return obb;
  }

  /** GetClippedWorldBoundingObb's local bounds. */
  static boundsScratch = { vec3_0: vec3.create(), vec3_1: vec3.create() };

  /**
   * Carbon GetWorldPosition (Tr2SkinnedObject.h:102-105): the object's position, `GetPosition`.
   *
   * @adapted writes into a caller-owned vector, as IWorldPosition takes it; Carbon returns it by value.
   * @param {vec3} out Receives the position.
   * @returns {vec3} out.
   * @carbon
   */
  GetWorldPosition(out)
  {
    return vec3.copy(out, this.GetPosition());
  }

  /**
   * Carbon GetWorldRotation (Tr2SkinnedObject.h:106-109): the object's rotation, `GetRotation`.
   *
   * @implemented
   * @returns {quat} The rotation decomposed from the transform.
   * @carbon
   */
  GetWorldRotation()
  {
    return this.GetRotation();
  }

  /** @carbon */
  lod = new Tr2SkinnedObjectLod();
  /** @carbon */
  _lastUpdateTime = 0;

  /**
   * Ours: when the garments last took the pose, Blue ticks, which their time reset measures from (CE-392's fix in
   * `UpdateBones`).
   */
  _lastClothTime = 0;

  /** @carbon */
  _skeletonTag = 0;

  /** @carbon */
  _boneList = [];

  /** Ours: whether `_boneList` was taken from the animation rig; null before the first update. */
  _boneListIsAnimRig = null;

  /**
   * Carbon `m_renderRigBoneList` (Tr2SkinnedObject.h): the render rig's joint names, the bone list while the updater
   * has none. Made again only when `_renderRigJoints` changes, so it keeps its identity between frames.
   * @type {string[]}
   */
  _renderRigBoneList = [];

  /** Ours: the skeleton joints `_renderRigBoneList` was made from; null before it is first made. */
  _renderRigJoints = null;

  /** Ours: maps the animation rig's bones to the render rig's joints for the skinning palette. */
  _rigBinding = new CjsCharacterRigBinding();

  /** Ours: the render joints `_rigBinding` was last bound from; null before the first bind. */
  _rigJoints = null;

  /** m_skinningMatrixFrameDelay (unsigned int) [READ] */
  @type.uint32
  frameDelay = 0;

  /** m_curveSets (PTriCurveSetVector) [READ, PERSIST] */
  @type.list("TriCurveSet")
  curveSets = new BlueList();

  /**
   * m_clothMeshes (PTr2ClothingActorVector) [READWRITE, PERSIST]: the garments simulated as cloth on this object
   * (Tr2SkinnedObject.h:200, _Blue.cpp:118 at trinity dbc510a98~1; removed with APEX in trinity dbc510a98).
   */
  @type.list("Tr2ClothingActor")
  clothMeshes = new BlueList();

  /**
   * m_lastTranslation (Vector3): the translation at the garments' last update, for the translation reset
   * (Tr2SkinnedObject.h:204, cpp:62 at trinity dbc510a98~1; removed with APEX in trinity dbc510a98).
   *
   * @carbon
   */
  _lastTranslation = vec3.create();

  /** m_maxBounds (Vector3) [READWRITE, PERSIST, NOTIFY] */


  @type.vec3
  explicitMaxBounds = vec3.create();

  /** m_minBounds (Vector3) [READWRITE, PERSIST, NOTIFY] */


  @type.vec3
  explicitMinBounds = vec3.create();

  /** m_updatePeriod (float) [READWRITE] */
  @type.float32
  updatePeriod = 0;

  /**
   * m_transform (PTriMatrix) [READ, PERSIST]: the object's world transform.
   * Carbon holds a PTriMatrix (a Blue object wrapping a Matrix); the port holds the
   * matrix itself as a mat4, and Black reads the embedded TriMatrix's _11.._44 into it.
   * Carbon's row-major Matrix has gl-matrix's byte layout, so no conversion is needed.
   * @type {mat4}
   */
  @type.mat4.wrapped("TriMatrix")
  transform = mat4.create();

  /**
   * Carbon GetTransform (Tr2SkinnedObject.h:57-60): the world transform, copied
   * into out.
   *
   * @implemented
   * @param {mat4} out
   * @returns {mat4} out
   * @carbon
   */
  GetTransform(out)
  {
    return mat4.copy(out, this.transform);
  }

  /**
   * Carbon: Tr2SkinnedObject::GetScaling (Tr2SkinnedObject.cpp:454-463): the world transform's scale, from its
   * decomposition (`Decompose`, ported as `mat4.decomposeCarbon`).
   *
   * @implemented
   * @param {vec3} out Receives the scale.
   * @returns {vec3} out
   * @carbon
   */
  GetScaling(out)
  {
    mat4.decomposeCarbon(this.transform, Tr2SkinnedObject.scratch.quat_0, Tr2SkinnedObject.scratch.vec3_3, out);
    return out;
  }

  /** m_visualModel (Tr2SkinnedModelPtr) [READWRITE, PERSIST, NOTIFY] */


  @type.object.ref("Tr2SkinnedModel")
  visualModel = null;

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_animationUpdater (ITr2AnimationUpdaterPtr) [READWRITE, PERSIST] */
  @type.object.ref("ITr2AnimationUpdater")
  animationUpdater = null;

  /** m_worldTransformUpdater (ITr2WorldTransformUpdaterPtr) [READWRITE, PERSIST] */
  @type.object.ref("ITr2WorldTransformUpdater")
  worldTransformUpdater = null;

  // MAP_ATTRIBUTE("highDetailModel", m_lod.m_highDetailProxy, READWRITE | PERSIST | NOTIFY)
  // (Tr2SkinnedObject_Blue.cpp:49-51): an attribute whose offset points into the
  // embedded Tr2SkinnedObjectLod m_lod (Tr2SkinnedObject.h:218). The accessors are
  // only that path; a write is a raw store, and NOTIFY then reaches OnModified.

  /**
   * Reads the high-detail proxy stored by the native LOD helper.
   *
   * @returns {import("#blue").IBlueObjectProxy|null} The proxy, or null when none is set.
   */


  @type.rootRef("IBlueObjectProxy")
  get highDetailModel()
  {
    return this.lod.highDetailProxy;
  }

  /**
   * Replaces the high-detail proxy stored by the native LOD helper.
   *
   * @param {import("#blue").IBlueObjectProxy|null} value The new proxy, or null.
   */
  set highDetailModel(value)
  {
    this.lod.highDetailProxy = value;
  }

  // MAP_ATTRIBUTE("lowDetailModel", m_lod.m_lowDetailProxy, READWRITE | PERSIST | NOTIFY)
  // (Tr2SkinnedObject_Blue.cpp:49-51): an attribute whose offset points into the
  // embedded Tr2SkinnedObjectLod m_lod (Tr2SkinnedObject.h:218). The accessors are
  // only that path; a write is a raw store, and NOTIFY then reaches OnModified.

  /**
   * Reads the low-detail proxy stored by the native LOD helper.
   *
   * @returns {import("#blue").IBlueObjectProxy|null} The proxy, or null when none is set.
   */


  @type.rootRef("IBlueObjectProxy")
  get lowDetailModel()
  {
    return this.lod.lowDetailProxy;
  }

  /**
   * Replaces the low-detail proxy stored by the native LOD helper.
   *
   * @param {import("#blue").IBlueObjectProxy|null} value The new proxy, or null.
   */
  set lowDetailModel(value)
  {
    this.lod.lowDetailProxy = value;
  }

  // MAP_ATTRIBUTE("mediumDetailModel", m_lod.m_mediumDetailProxy, READWRITE | PERSIST | NOTIFY)
  // (Tr2SkinnedObject_Blue.cpp:49-51): an attribute whose offset points into the
  // embedded Tr2SkinnedObjectLod m_lod (Tr2SkinnedObject.h:218). The accessors are
  // only that path; a write is a raw store, and NOTIFY then reaches OnModified.

  /**
   * Reads the medium-detail proxy stored by the native LOD helper.
   *
   * @returns {import("#blue").IBlueObjectProxy|null} The proxy, or null when none is set.
   */


  @type.rootRef("IBlueObjectProxy")
  get mediumDetailModel()
  {
    return this.lod.mediumDetailProxy;
  }

  /**
   * Replaces the medium-detail proxy stored by the native LOD helper.
   *
   * @param {import("#blue").IBlueObjectProxy|null} value The new proxy, or null.
   */
  set mediumDetailModel(value)
  {
    this.lod.mediumDetailProxy = value;
  }

  /**
   * m_lod.GetCurrentLod() (int) [READ]
   *
   * @returns {number} The selected detail index: 0 high, 1 medium, 2 low, or -1 before selection.
   */
  @type.int32
  get currentLod()
  {
    return this.lod.GetCurrentLod();
  }

  /** m_numRenderRigBones (unsigned int) [READ] */
  @type.uint32
  renderRigBoneCount = 0;

  /** m_skinningMatrixCount (unsigned int) [READ] */
  @type.uint32
  skinningMatrixCount = 0;

  /** m_useDynamicBounds (bool) [READWRITE] */
  @type.boolean
  useDynamicBounds = true;

  /** m_useExplicitBounds (bool) [READWRITE, PERSIST, NOTIFY] */


  @type.boolean
  useExplicitBounds = false;

  /** m_estimatedPixelDiameter (float) [READ] */
  @type.float32
  estimatedPixelDiameter = 0;

  /** m_display (bool) [READWRITE, PERSIST] */
  @type.boolean
  display = true;

  /**
   * Carbon (Incarna, trinity 24d033fa~1): Tr2SkinnedObject::GetSkinningMatrixFrameDelay (Tr2SkinnedObject.cpp:851-854).
   * Current Carbon retains the declaration but dropped the body; nothing calls it now.
   * This reads the stored delay, without adding delayed skinning to the current immediate palette path.
   *
   * @implemented
   * @returns {number} The stored frame delay.
   * @carbon
   */
  GetSkinningMatrixFrameDelay()
  {
    return this.frameDelay;
  }

  /**
   * Carbon (Incarna, trinity 24d033fa~1): Tr2SkinnedObject::ExplicitBoundsChanged (Tr2SkinnedObject.h:131).
   * Empty base hook, which `_OnNotifyMember` calls when the explicit bounds change. Current Carbon dropped it.
   *
   * @implemented
   * @protected
   * @returns {void}
   * @carbon
   */
  _ExplicitBoundsChanged()
  {
  }

  /**
   * Carbon INotify hook: retains active model changes in the selected proxy, and, as Incarna's did, tells the object
   * its explicit bounds changed (Tr2SkinnedObject.cpp:895-910 at trinity 24d033fa~1; current Carbon keeps only the model
   * branch).
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @param {string} propertyName The changed member's name.
   * @returns {boolean} True when `visualModel` changed and was handed to the LOD helper, or an explicit bound changed;
   *   false otherwise.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "visualModel"))
    {
      this.lod.OnModelChanged(this.visualModel);
      return true;
    }
    if (IsMatch(propertyName, "useExplicitBounds") || IsMatch(propertyName, "explicitMinBounds") || IsMatch(propertyName, "explicitMaxBounds"))
    {
      this._ExplicitBoundsChanged();
      return true;
    }
    return false;
  }

  /**
   * Carbon method GetCurrentLod.
   *
   * @implemented
   * @returns {number} The selected detail index: 0 high, 1 medium, 2 low, or -1 before selection.
   * @carbon
   */
  GetCurrentLod()
  {
    return this.lod.GetCurrentLod();
  }

  /**
   * Carbon SetHighDetailModel (Tr2SkinnedObject.cpp:760-763): hands the model to the LOD helper, which makes its
   * proxy when it has none.
   *
   * @implemented
   * @param {import("./Tr2SkinnedModel.js").Tr2SkinnedModel|null} model The high-detail model.
   * @carbon
   */
  SetHighDetailModel(model)
  {
    this.lod.SetHighDetailModel(model);
  }

  /**
   * Carbon SetMediumDetailModel (Tr2SkinnedObject.cpp:765-768): hands the model to the LOD helper, which makes its
   * proxy when it has none.
   *
   * @implemented
   * @param {import("./Tr2SkinnedModel.js").Tr2SkinnedModel|null} model The medium-detail model.
   * @carbon
   */
  SetMediumDetailModel(model)
  {
    this.lod.SetMediumDetailModel(model);
  }

  /**
   * Carbon SetLowDetailModel (Tr2SkinnedObject.cpp:770-773): hands the model to the LOD helper, which makes its
   * proxy when it has none.
   *
   * @implemented
   * @param {import("./Tr2SkinnedModel.js").Tr2SkinnedModel|null} model The low-detail model.
   * @carbon
   */
  SetLowDetailModel(model)
  {
    this.lod.SetLowDetailModel(model);
  }

  /**
   * Carbon's base bounds implementation is deliberately an inline false stub.
   *
   * @implemented
   * @param {vec4} _out Would receive the sphere; unused.
   * @returns {boolean} Always false.
   * @carbon
   */
  GetBoundingSphere(_out)
  {
    return false;
  }

  /**
   * Carbon's base world-bounds implementation is deliberately an inline false stub.
   *
   * @implemented
   * @param {vec3} _min Would receive the minimum corner; unused.
   * @param {vec3} _max Would receive the maximum corner; unused.
   * @returns {boolean} Always false.
   * @carbon
   */
  GetWorldBoundingBox(_min, _max)
  {
    return false;
  }

  /**
   * Selects one whole skinned model through the native LOD helper.
   *
   * @adapted The caller supplies the frustum and the LOD proxy. A changed visual model is
   *   posed immediately through this class's CPU UpdateBones implementation.
   * @param {TriFrustum|null} frustum The view frustum; nothing is selected without one.
   * @carbon
   */
  SetLOD(frustum)
  {
    if (!frustum)
    {
      return;
    }

    const vec4_0 = Tr2SkinnedObject.scratch.vec4_0;
    if (this.GetBoundingSphere(vec4_0)
      && frustum.IsSphereVisible(vec4_0, true))
    {
      const estimate = frustum.GetPixelSizeAccross(vec4_0);
      if (estimate >= 0 && estimate < 1000000)
      {
        this.estimatedPixelDiameter = estimate;
      }
    }

    const model = this.lod.SetLOD(frustum, this.estimatedPixelDiameter);

    if (model && model !== this.visualModel)
    {
      this.visualModel = model;
      this.skinningMatrixCount = 0;
      this.UpdateBones(this._lastUpdateTime, null);
    }
  }

  /**
   * Carbon GetBoundingBoxInLocalSpace (Tr2SkinnedObject.cpp:808-813, MAP_METHOD_AND_WRAP): the local box, zero when
   * there is none.
   *
   * @adapted a min/max pair stands for Carbon's AxisAlignedBoundingBox, returned by value.
   * @returns {{ min: vec3, max: vec3 }} A new box.
   */
  GetBoundingBoxInLocalSpace()
  {
    const result = { min: vec3.create(), max: vec3.create() }; // alloc: Carbon returns the box by value
    this.GetLocalBoundingBox(result.min, result.max);
    return result;
  }

  /**
   * Carbon method ResetAnimationBindings (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  ResetAnimationBindings()
  {
    if (this.visualModel)
    {
      this.visualModel.ResetBindings();
    }
  }

  /**
   * Carbon method GetSkeletonTag (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   * @returns {number} The skeleton tag, which UpdateBones advances each time it rebuilds the rig mapping.
   */
  GetSkeletonTag()
  {
    return this._skeletonTag;
  }

  /**
   * Carbon PrePhysicsUpdate (Tr2SkinnedObject.h:43, cpp:60-81): once per update period, and only with a visual
   * model on a skeleton, runs the animation updater's PrePhysicsAnimation with the object's transform.
   *
   * @implemented
   * @param {number} time Blue time in ticks.
   * @returns {void}
   * @carbon
   */
  PrePhysicsUpdate(time)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2SkinnedObject::PrePhysicsUpdate");
    try
    {
      const deltaTime = time - this._lastUpdateTime;
      if (CcpTime.timeAsFloat(deltaTime) < this.updatePeriod) return;
      if (!this.visualModel || !this.visualModel.GetSkeleton()) return;
      if (this.animationUpdater) this.animationUpdater.PrePhysicsAnimation(time, this.transform);
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon PostPhysicsUpdate (Tr2SkinnedObject.h:44, cpp:83-128): once per update period, updates the curve sets;
   * then, with a visual model on a skeleton, runs the animation updater's PostPhysicsAnimation, the bones, the
   * world-transform updater, and drops the visual model when the LOD helper unloads it.
   *
   * @implemented
   * @param {number} time Blue time in ticks.
   * @param {object|null} clothScene The interior scene's cloth scene, handed to the bones' update; null
   *   where the holder has none.
   * @returns {void}
   * @carbon
   */
  PostPhysicsUpdate(time, clothScene)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2SkinnedObject::PostPhysicsUpdate");
    try
    {
      const deltaTime = time - this._lastUpdateTime;
      if (CcpTime.timeAsFloat(deltaTime) < this.updatePeriod) return;
      this._lastUpdateTime = time;

      for (let i = 0; i < this.curveSets.length; i++) this.curveSets[i].Update(CcpTime.timeAsDouble(time));

      if (!this.visualModel || !this.visualModel.GetSkeleton()) return;
      if (this.animationUpdater) this.animationUpdater.PostPhysicsAnimation(time, this.transform);
      this.UpdateBones(time, clothScene);

      // cpp:112-115.
      if (this.worldTransformUpdater) this.worldTransformUpdater.UpdateTransform(time, this.transform);

      // cpp:120-123.
      if (this.lod.UnloadLodIfNeeded(time, deltaTime)) this.visualModel = null;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon native method UpdateBones.
   *
   * @adapted Implements the immediate CPU rig mapping, 3x4 palette and dynamic
   *   bounds. Delayed queues and backend upload remain outside this update.
   *   Bounds validity resets before early returns and follows current
   *   animation transforms (cpp:134,263-268). After the palette it hands each
   *   garment the pose, as at trinity dbc510a98~1 (Tr2SkinnedObject.cpp:361-398).
   *   The render rig's names are made again when the skeleton's joints change, where Carbon makes them again only on a
   *   changed joint count (CE-475, marked at the site). A bone list that is not the cached one is new, as Carbon
   *   compares the pointer (cpp:196-201), and the mapping is rebuilt only when the rig changes, the count changes or
   *   binding it again changes it.
   * @param {number} [time=0] Blue time in ticks.
   * @param {object|null} [clothScene=null] The cloth scene a garment not in one enters.
   * @carbon
   */
  UpdateBones(time = 0, clothScene = null)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2SkinnedObject::UpdateBones");
    try
    {
      this._hasDynamicBounds = false;

      const model = this.visualModel;
      if (!model) return;

      const skeleton = model.GetSkeleton();
      if (!skeleton) return;

      // cpp:147-158: an updater not set up yet has no bones (Carbon's null list), so the model's own skeleton is used.
      const renderJoints = skeleton.joints;
      const updaterBoneList = this.animationUpdater ? this.animationUpdater.GetAnimationBoneList() : null;
      const usesAnimationRig = updaterBoneList !== null && updaterBoneList.length !== 0;
      let boneNames;

      if (usesAnimationRig)
      {
        boneNames = updaterBoneList;
        this.renderRigBoneCount = renderJoints.length;
      }
      else
      {
        // The render rig's names, kept (cpp:160-193); an empty skeleton has one missing bone (cpp:179-189).
        // Fix (Tr2SkinnedObject.cpp:166-177; Carbon known defect CE-475): Carbon makes the names again only when the
        // joint count changes, so a skeleton swapped for one of the same count keeps the old names and maps its bones
        // wrongly; they are made again whenever the skeleton's joints change.
        if (renderJoints !== this._renderRigJoints)
        {
          this._renderRigJoints = renderJoints;
          this._renderRigBoneList = renderJoints.length !== 0 ? renderJoints.map(joint => joint.name) : [ "Render_rig_missing" ];
        }
        boneNames = this._renderRigBoneList;
        this.renderRigBoneCount = boneNames.length;
      }

      // cpp:196-201: a list that is not the cached one is a new list.
      const sourceChanged = usesAnimationRig !== this._boneListIsAnimRig;
      const namesChanged = boneNames !== this._boneList;
      if (namesChanged)
      {
        this._boneList = boneNames;
        this._boneListIsAnimRig = usesAnimationRig;
      }

      // The binding is made again only when the names, their count or the skeleton's joints changed, as Carbon
      // rebuilds its mapping only on a changed count or bone list (cpp:141-219); bound again from the same inputs it
      // would not change.
      const countChanged = this.skinningMatrixCount !== boneNames.length;
      let bindingChanged = false;
      if (namesChanged || countChanged || renderJoints !== this._rigJoints)
      {
        bindingChanged = this._rigBinding.Bind(renderJoints, boneNames);
        this._rigJoints = renderJoints;
      }
      const rebuildMapping = sourceChanged || countChanged || bindingChanged;

      model.BindToRig(boneNames, boneNames.length, rebuildMapping);

      if (rebuildMapping)
      {
        this._skeletonTag = (this._skeletonTag + 1) >>> 0;
        this.skinningMatrixCount = boneNames.length;
        model.ResetBindings();
      }

      const animationTransforms = this.animationUpdater ? this.animationUpdater.GetAnimationTransforms() : null;
      if (animationTransforms !== null && animationTransforms.length !== 0)
      {
        this._hasDynamicBounds = model.GetDynamicBoundingBox(animationTransforms, this._minDynamicBounds, this._maxDynamicBounds);
      }

      this._rigBinding.Update(usesAnimationRig ? animationTransforms : null);

      // Tr2SkinnedObject.cpp:361-398 at trinity dbc510a98~1: the garments take the pose and the palette, and teleport
      // after a long delay or a long move.
      if ((rebuildMapping || this.lod.IsSimulatingCloth(Tr2SkinnedObject.maxClothLod)) && this.clothMeshes.length !== 0)
      {
        let continuousFlag = Tr2ClothingActor.UpdateStateFlag.IS_CONTINUOUS;

        // Fix (Tr2SkinnedObject.cpp:124, 141, 367 at trinity dbc510a98~1; Carbon known defect CE-392): Carbon measures
        // from m_lastUpdateTime, which PostPhysicsUpdate sets to this time before it calls here, so the delta is always 0
        // and only the translation resets the garments; the port measures from the garments' last update, so a long
        // pause resets them too.
        const td = CcpTime.timeAsFloat(time - this._lastClothTime);
        this._lastClothTime = time;

        const t = this.transform;
        const dx = t[12] - this._lastTranslation[0];
        const dy = t[13] - this._lastTranslation[1];
        const dz = t[14] - this._lastTranslation[2];
        const len = Math.sqrt(dx * dx + dy * dy + dz * dz);

        vec3.set(this._lastTranslation, t[12], t[13], t[14]);

        if (td > Tr2SkinnedObject.clothTimeDeltaResetThreshold)
        {
          CcpLog.CCP_LOGWARN("Tr2ClothingActor::UpdateState: Resetting cloth as time delta is above threshold");
          continuousFlag = Tr2ClothingActor.UpdateStateFlag.IS_NOT_CONTINUOUS;
        }
        else if (len > Tr2SkinnedObject.clothTranslationResetThreshold)
        {
          CcpLog.CCP_LOGWARN("Tr2ClothingActor::UpdateState: Resetting cloth as translation delta is above threshold");
          continuousFlag = Tr2ClothingActor.UpdateStateFlag.IS_NOT_CONTINUOUS;
        }

        const palette = this._rigBinding.GetPalette();
        for (let i = 0; i < this.clothMeshes.length; i++)
        {
          const actor = this.clothMeshes[i];
          actor.BindToRig(boneNames, boneNames.length, rebuildMapping);
          actor.UpdateState(this.transform, palette, this.skinningMatrixCount, continuousFlag, clothScene);
        }
      }
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon native method GetSkinningMatrices.
   *
   * @adapted Returns the rig binding's held CPU palette, rewritten by each update, rather than a pointer into the
   *   native delayed skinning queue.
   * @returns {Float32Array} The 3x4 palette, twelve floats per animation-rig bone.
   * @carbon
   */
  GetSkinningMatrices()
  {
    return this._rigBinding.GetPalette();
  }

  /**
   * The bone's index in the animation's bone list, or 0xffffffff. A list the skinning is not bound to yet
   * (`UpdateBones`) finds nothing.
   * Carbon: Tr2SkinnedObject::GetBoneIndex (trinity/trinity/Tr2SkinnedObject.cpp:335-358), MAP_METHOD_AND_WRAP.
   *
   * @adapted the list carries its own count, where Carbon's updater writes it through a reference.
   * @param {string} boneName The bone's name.
   * @returns {number} The index, or 0xffffffff, Carbon's ~0u.
   */
  GetBoneIndex(boneName)
  {
    if (!this.animationUpdater) return 0xffffffff;

    const bones = this.animationUpdater.GetAnimationBoneList();
    if (bones.length === 0 || bones.length !== this.skinningMatrixCount) return 0xffffffff;

    const index = bones.indexOf(boneName);
    return index === -1 ? 0xffffffff : index;
  }

  /**
   * Carbon method GetBonePosition (MAP_METHOD_AND_WRAP).
   *
   * @adapted Reads the CarbonEngineJS animation updater's matrix array and supports
   *   caller-provided vector output.
   * @param {number} joint The bone's index in the animation's bone list.
   * @param {vec3} out Receives the position.
   * @returns {vec3} out: the bone transform's translation, or zero when GetBoneTransform finds no transform.
   */
  GetBonePosition(joint, out)
  {
    const transform = this.GetBoneTransform(joint);

    if (!transform)
    {
      return vec3.set(out, 0, 0, 0);
    }

    return vec3.set(out, transform[12], transform[13], transform[14]);
  }

  /**
   * Carbon native method GetBoneTransform.
   *
   * @adapted Returns a matrix from the CarbonEngineJS animation updater's transform array
   *   rather than a native pointer.
   * @param {number} joint The bone's index in the animation's bone list.
   * @returns {mat4|null} The updater's transform for the bone, or null without an updater, for an index that is not
   *   an integer or is out of range, or past the bound skinning matrix count.
   * @carbon
   */
  GetBoneTransform(joint)
  {
    if (!this.animationUpdater) return null;

    const index = Number(joint);
    const transforms = this.animationUpdater.GetAnimationTransforms();

    if (!Number.isInteger(index)
      || index < 0
      || index >= transforms.length
      || (this.skinningMatrixCount > 0 && index >= this.skinningMatrixCount))
    {
      return null;
    }

    return transforms[index] || null;
  }

  /**
   * Carbon method PrintAllBones (MAP_METHOD_AND_WRAP).
   *
   * @notImplemented not yet ported: Carbon logs the animation updater's bone list and the render rig's joint names (Tr2SkinnedObject.cpp:360-388).
   * @param {...*} args Carbon's arguments; unused, the method throws.
   */
  PrintAllBones(...args)
  {
    throw new Error("Tr2SkinnedObject.PrintAllBones is not implemented in CarbonEngineJS.");
  }


  /**
   * Carbon's default visibility answer for a renderable.
   *
   * @carbon
   * @implemented
   * @param {EveUpdateContext} _updateContext Frame update context.
   * @returns {boolean} True for the base implementation.
   * @delegates ITr2Renderable#IsVisible
   */
  IsVisible(_updateContext)
  {
    return ITr2Renderable.prototype.IsVisible.call(this, _updateContext);
  }

  /**
   * Reports whether the visual model has transparent geometry.
   *
   * Carbon: Tr2SkinnedObject::HasTransparentBatches (trinity/trinity/Tr2SkinnedObject.cpp:603-610).
   *
   * @implemented
   * @returns {boolean} False without a visual model.
   * @carbon
   */
  HasTransparentBatches()
  {
    if (this.visualModel) return this.visualModel.HasTransparency();
    return false;
  }

  /**
   * Returns the transform's translation storage.
   *
   * Carbon: Tr2SkinnedObject::GetPosition (trinity/trinity/Tr2SkinnedObject.h:62-65).
   *
   * @adapted A typed-array view represents the Vector3 reference into the matrix.
   * @returns {Float32Array} A view of the transform's translation.
   * @carbon
   */
  GetPosition()
  {
    return this.transform.subarray(12, 15); // alloc: the caller holds Carbon's reference into the matrix.
  }

  /**
   * Returns the rotation from the transform's native decomposition.
   *
   * Carbon: Tr2SkinnedObject::GetRotation (trinity/trinity/Tr2SkinnedObject.cpp:431-440).
   *
   * @adapted A fresh quaternion array represents Carbon's by-value result; the other outputs use scratch storage.
   * @returns {quat} The decomposed rotation, independent of later calls.
   * @carbon
   */
  GetRotation()
  {
    const result = quat.create(); // alloc: the caller owns Carbon's by-value rotation result.
    mat4.decomposeCarbon(this.transform, result, Tr2SkinnedObject.scratch.vec3_3, Tr2SkinnedObject.scratch.vec3_2);
    return result;
  }

  /**
   * Writes the transform's translation.
   *
   * Carbon: Tr2SkinnedObject::SetPosition (trinity/trinity/Tr2SkinnedObject.cpp:424-429).
   *
   * @implemented
   * @param {vec3} pos The position.
   * @returns {void}
   * @carbon
   */
  SetPosition(pos)
  {
    this.transform[12] = pos[0];
    this.transform[13] = pos[1];
    this.transform[14] = pos[2];
  }

  /**
   * Rebuilds the transform with a new rotation, keeping its scale and translation.
   *
   * Carbon: Tr2SkinnedObject::SetRotation (trinity/trinity/Tr2SkinnedObject.cpp:442-452).
   *
   * @implemented
   * @param {quat} rotQuat The rotation.
   * @returns {void}
   * @carbon
   */
  SetRotation(rotQuat)
  {
    const { vec3_2, vec3_3, quat_0 } = Tr2SkinnedObject.scratch;
    mat4.decomposeCarbon(this.transform, quat_0, vec3_3, vec3_2);
    // Carbon TransformationMatrix( tmpScale, rotQuat, tmpTranslation ) on the shared byte layout.
    mat4.fromRotationTranslationScale(this.transform, rotQuat, vec3_3, vec3_2);
  }

  /**
   * Rebuilds the transform with a new scale, keeping its rotation and translation.
   *
   * Carbon: Tr2SkinnedObject::SetScaling (trinity/trinity/Tr2SkinnedObject.cpp:465-473).
   *
   * @implemented
   * @param {vec3} scaleVec The scale.
   * @returns {void}
   * @carbon
   */
  SetScaling(scaleVec)
  {
    const { vec3_2, vec3_3, quat_0 } = Tr2SkinnedObject.scratch;
    mat4.decomposeCarbon(this.transform, quat_0, vec3_3, vec3_2);
    // Carbon TransformationMatrix( scaleVec, tmpRotation, tmpTranslation ) on the shared byte layout.
    mat4.fromRotationTranslationScale(this.transform, quat_0, vec3_3, scaleVec);
  }

  /**
   * MAP_PROPERTY "translation" (Tr2SkinnedObject_Blue.cpp:42): GetPosition and SetPosition.
   *
   * @type {vec3}
   * @returns {Float32Array} A view of the transform's translation.
   */
  @type.vec3
  get translation()
  {
    return this.GetPosition();
  }

  /**
   * Moves the object, through SetPosition.
   *
   * @param {vec3} value The position.
   */
  set translation(value)
  {
    this.SetPosition(value);
  }

  /**
   * MAP_PROPERTY "rotation" (Tr2SkinnedObject_Blue.cpp:43): GetRotation and SetRotation.
   *
   * @type {quat}
   * @returns {quat} The decomposed rotation, independent of later calls.
   */
  @type.quat
  get rotation()
  {
    return this.GetRotation();
  }

  /**
   * Turns the object, through SetRotation.
   *
   * @param {quat} value The rotation.
   */
  set rotation(value)
  {
    this.SetRotation(value);
  }

  /**
   * MAP_PROPERTY "scaling" (Tr2SkinnedObject_Blue.cpp:44): GetScaling and SetScaling.
   *
   * @type {vec3}
   * @returns {vec3} A new vector holding the scale.
   */
  @type.vec3
  get scaling()
  {
    return this.GetScaling(vec3.create()); // alloc: Carbon's by-value scale
  }

  /**
   * Scales the object, through SetScaling.
   *
   * @param {vec3} value The scale.
   */
  set scaling(value)
  {
    this.SetScaling(value);
  }
}

