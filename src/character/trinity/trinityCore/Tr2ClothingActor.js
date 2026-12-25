// Removed from Carbon with APEX: its donor is at trinity dbc510a98~1, Apex/Tr2ClothingActor.h, .cpp, _Blue.cpp and Apex/Apex.cpp.
import { exposure as be } from "#be";
import { type } from "#schema";
import { blue } from "#blue";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import * as CcpLog from "#logging";
import { IBlueAsyncResNotifyTarget } from "../../../blue/interfaces/IBlueAsyncResNotifyTarget.js";

/**
 * One garment simulated as cloth on a skinned object: `Tr2SkinnedObject.clothMeshes` holds it, its `UpdateBones`
 * hands it the pose each frame, and its `GetBatches` gathers the garment's batches. It loads its clothing asset from
 * `resPath` (`Tr2ClothingRes`) and enters its object's cloth scene.
 *
 * Carbon removed the class with APEX in trinity dbc510a98. Its members and methods are those of
 * `Apex/Tr2ClothingActor.h` (:29-212), `.cpp` and `_Blue.cpp` (:48-314) at dbc510a98~1, as a build without APEX's SDK
 * runs them: 64-bit builds never initialize APEX (`Tr2Apex::InitializeApex`, Apex/Apex.cpp:367-370), so no scene has
 * an APEX scene, the actor never makes its APEX clothing actor, and it draws nothing. Not ported: the morph-target
 * members and `SetMorphResWeights`, wind, `blendVelocity`, the LOD weights and solver parameters APEX read,
 * `visualize` and `GetWorldBoundingBox`.
 */
@be.define({
  name: "Tr2ClothingActor",
  // Apex/Tr2ClothingActor.h:29-31 at trinity dbc510a98~1: the C++ base list, in Carbon's order.
  inherit: [ IInitialize, IBlueAsyncResNotifyTarget ],
  // Apex/Tr2ClothingActor_Blue.cpp:50-51 at trinity dbc510a98~1.
  interfaces: [ IInitialize ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.PROP, "resPath" ],
    [ be.ATTR, "resPath", be.PERSISTONLY, "_resPath" ],
    [ be.ATTR, "clothingRes", be.READ ],
    [ be.ATTR, "effect", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "depthEffect", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "depthNormalEffect", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "effectReversed", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "depthEffectReversed", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "depthNormalEffectReversed", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "isInScene", be.READ ],
    [ be.ATTR, "resetCloth", be.READWRITE ],
    [ be.ATTR, "useTransparentBatches", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "useSHLighting", be.READWRITE | be.PERSIST ]
  ]
})
export class Tr2ClothingActor extends IInitialize
{
  /**
   * Carbon UpdateStateFlag (Apex/Tr2ClothingActor.h:48-52 at trinity dbc510a98~1): whether an update continues the last
   * one, or teleports the cloth to its skinned position.
   */
  static UpdateStateFlag = Object.freeze({
    IS_NOT_CONTINUOUS: 0,
    IS_CONTINUOUS: 1
  });

  /** The suffix the actor requests its asset with, as Carbon's did (Apex/Tr2ClothingActor.cpp:72 at trinity dbc510a98~1). */
  static resourceEx = "cloth";

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_resPath (std::string) [PERSISTONLY]: the asset's path; the `resPath` property sets it and loads it. */
  @type.string
  _resPath = "";

  /** m_clothingRes (Tr2ClothingResPtr) [READ]: the asset loaded from `resPath`. */
  @type.object.ref("Tr2ClothingRes")
  clothingRes = null;

  /** m_effect (Tr2MaterialPtr) [READWRITE, PERSIST]: draws the garment. */
  @type.object.ref("Tr2Material")
  effect = null;

  /** m_depthEffect (Tr2MaterialPtr) [READWRITE, PERSIST]: draws the garment into the shadow map. */
  @type.object.ref("Tr2Material")
  depthEffect = null;

  /** m_depthNormalEffect (Tr2MaterialPtr) [READWRITE, PERSIST]: draws the garment in the pre-pass. */
  @type.object.ref("Tr2Material")
  depthNormalEffect = null;

  /** m_effectReversed (Tr2MaterialPtr) [READWRITE, PERSIST]: `effect` with the triangles in reversed order. */
  @type.object.ref("Tr2Material")
  effectReversed = null;

  /** m_depthEffectReversed (Tr2MaterialPtr) [READWRITE, PERSIST]: `depthEffect` with the triangles reversed. */
  @type.object.ref("Tr2Material")
  depthEffectReversed = null;

  /** m_depthNormalEffectReversed (Tr2MaterialPtr) [READWRITE, PERSIST]: `depthNormalEffect` with the triangles reversed. */
  @type.object.ref("Tr2Material")
  depthNormalEffectReversed = null;

  /** m_isInScene (bool) [READ]: added to a cloth scene. */
  @type.boolean
  isInScene = false;

  /** m_resetCloth (bool) [READWRITE]: the next update teleports the cloth to its skinned position, then clears it. */
  @type.boolean
  resetCloth = false;

  /** m_useTransparentBatches (bool) [READWRITE, PERSIST]: draws in the transparent list, not the decal list. */
  @type.boolean
  useTransparentBatches = false;

  /** m_useSHLighting (bool) [READWRITE, PERSIST] */
  @type.boolean
  useSHLighting = false;

  /**
   * m_clothingActor (Apex/Tr2ClothingActor.h:156 at trinity dbc510a98~1): the APEX clothing actor, made when the actor
   * enters a scene with an APEX scene; without APEX, never.
   *
   * @type {null}
   * @carbon
   */
  _clothingActor = null;

  /**
   * m_boneMap (Apex/Tr2ClothingActor.h:171 at trinity dbc510a98~1): by the asset's bone index, the animation's.
   *
   * @carbon
   */
  _boneMap = [];

  /**
   * m_lastBoundBoneList (Apex/Tr2ClothingActor.h:172 at trinity dbc510a98~1): the bone list last bound to.
   *
   * @carbon
   */
  _lastBoundBoneList = null;

  /**
   * The asset's path.
   * Carbon GetResPath (Apex/Tr2ClothingActor.cpp:222-225 at trinity dbc510a98~1).
   *
   * @implemented
   * @returns {string}
   */
  @type.string
  get resPath()
  {
    return this.GetResPath();
  }

  /**
   * @implemented
   * @param {string} value The asset's path.
   */
  set resPath(value)
  {
    this.SetResPath(value);
  }

  /**
   * Carbon GetResPath (Apex/Tr2ClothingActor.cpp:222-225 at trinity dbc510a98~1).
   *
   * @implemented
   * @returns {string}
   * @carbon
   */
  GetResPath()
  {
    return this._resPath;
  }

  /**
   * Sets the asset's path and loads it.
   * Carbon SetResPath (Apex/Tr2ClothingActor.cpp:227-231 at trinity dbc510a98~1).
   *
   * @implemented
   * @param {string} value The path.
   * @returns {void}
   * @carbon
   */
  SetResPath(value)
  {
    this._resPath = value;
    this.Initialize();
  }

  /**
   * Lets go of the APEX clothing actor and of the resource it held, and requests the resource at `resPath` with
   * `cloth`.
   * Carbon Tr2ClothingActor::Initialize (Apex/Tr2ClothingActor.cpp:62-80 at trinity dbc510a98~1).
   *
   * @implemented
   * @returns {boolean} True.
   * @carbon
   */
  Initialize()
  {
    this.Cleanup();

    if (this.clothingRes !== null)
    {
      this.clothingRes.RemoveNotifyTarget(this);
      this.clothingRes = null;
    }

    this.clothingRes = this._resPath ? blue.resMan.GetResource(this._resPath, { ex: Tr2ClothingActor.resourceEx }) : null;

    if (this.clothingRes !== null)
    {
      this.clothingRes.AddNotifyTarget(this);
    }
    return true;
  }

  /**
   * Enters the cloth scene and makes its APEX clothing actor there; a scene with no APEX scene, which every scene is
   * without APEX, is logged and nothing is added.
   * Carbon Tr2ClothingActor::AddToApexScene (Apex/Tr2ClothingActor.cpp:82-198 at trinity dbc510a98~1).
   *
   * @adapted no APEX: no scene has an APEX scene (Apex/Apex.cpp:367-370), so every call takes Carbon's first return (cpp:84-88)
   * @param {object|null} _clothScene The cloth scene.
   * @returns {void}
   * @carbon
   */
  AddToApexScene(_clothScene)
  {
    CcpLog.CCP_LOGERR("AddToApexScene: null scene");
  }

  /**
   * Lets go of the APEX clothing actor and of its resource's owner link.
   * Carbon: ~Tr2ClothingActor (trinity/trinity/Apex/Tr2ClothingActor.cpp:51-60 at dbc510a98~1) is removed; its body:
   * Cleanup, then RemoveNotifyTarget.
   *
   * @returns {void}
   */
  _Destructor()
  {
    this.Cleanup();

    if (this.clothingRes !== null)
    {
      this.clothingRes.RemoveNotifyTarget(this);
    }
  }

  /**
   * Leaves the cloth scene.
   * Carbon Tr2ClothingActor::RemoveFromApexScene (Apex/Tr2ClothingActor.cpp:200-204 at trinity dbc510a98~1).
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  RemoveFromApexScene()
  {
    this.isInScene = false;
    this.Cleanup();
  }

  /**
   * Lets go of the APEX clothing actor.
   * Carbon Tr2ClothingActor::Cleanup (Apex/Tr2ClothingActor.cpp:233-251 at trinity dbc510a98~1).
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  Cleanup()
  {
    this._clothingActor = null;
  }

  /**
   * Before the resource reloads, lets go of the APEX clothing actor.
   * Carbon Tr2ClothingActor::ReleaseCachedData (Apex/Tr2ClothingActor.cpp:206-209 at trinity dbc510a98~1).
   *
   * @implemented
   * @param {Tr2ClothingRes} _resource The resource.
   * @returns {void}
   * @carbon
   */
  ReleaseCachedData(_resource)
  {
    this.Cleanup();
  }

  /**
   * When the resource has loaded, lets go of an APEX clothing actor made from its earlier data, so the next update
   * makes it again.
   * Carbon Tr2ClothingActor::RebuildCachedData (Apex/Tr2ClothingActor.cpp:211-220 at trinity dbc510a98~1).
   *
   * @implemented
   * @param {Tr2ClothingRes} _resource The resource.
   * @returns {void}
   * @carbon
   */
  RebuildCachedData(_resource)
  {
    if (this.isInScene && this._clothingActor !== null)
    {
      this.Cleanup();
    }
  }

  /**
   * Lets go of the resource for good: the APEX clothing actor, the slot, so the next update requests it again from
   * `resPath`, and the owner link.
   *
   * Carbon never expires a resource, so it has no such callback; resMan calls it when the link expires.
   * @param {Tr2ClothingRes} resource The resource.
   * @returns {void}
   */
  RemoveCachedData(resource)
  {
    this.ReleaseCachedData(resource);
    if (this.clothingRes === resource) this.clothingRes = null;
    resource.RemoveNotifyTarget(this);
  }

  /**
   * The APEX clothing actor, which draws the actor: none without APEX.
   * Carbon Tr2ClothingActor::GetApexRenderable (Apex/Tr2ClothingActor.cpp:253-256 at trinity dbc510a98~1).
   *
   * @implemented
   * @returns {null}
   * @carbon
   */
  GetApexRenderable()
  {
    return this._clothingActor;
  }

  /**
   * Maps the animation's bones to the asset's, again when the bone list changed or `forceRebind` is set.
   * Carbon Tr2ClothingActor::BindToRig (Apex/Tr2ClothingActor.cpp:363-370 at trinity dbc510a98~1).
   *
   * @implemented
   * @param {string[]} boneList The animation's bone names.
   * @param {number} numBones How many there are.
   * @param {boolean} forceRebind Binds again with an unchanged list.
   * @returns {void}
   * @carbon
   */
  BindToRig(boneList, numBones, forceRebind)
  {
    if (this.clothingRes !== null && (forceRebind || boneList !== this._lastBoundBoneList))
    {
      this.clothingRes.BindToRig(boneList, numBones, this._boneMap);
      this._lastBoundBoneList = boneList;
    }
  }

  /**
   * Hands the frame's pose to the APEX clothing actor, first entering the scene it is given when it is in none; with
   * no APEX clothing actor it hands nothing.
   * Carbon Tr2ClothingActor::UpdateState (Apex/Tr2ClothingActor.cpp:276-361 at trinity dbc510a98~1).
   *
   * @adapted first renews its resource's owner link, requesting the resource again when resMan let it go, which Carbon,
   *   never expiring a resource, lacks; without APEX the actor is never made, so it returns there (cpp:283-286)
   * @param {mat4} _globalPose The object's world transform.
   * @param {Float32Array} _skinningMatrices The frame's 3x4 skinning palette, twelve floats a bone.
   * @param {number} _skinningMatrixCount How many bones the palette holds.
   * @param {number} _continuousFlag A `Tr2ClothingActor.UpdateStateFlag`.
   * @param {object|null} clothScene The cloth scene, or null.
   * @returns {void}
   * @carbon
   */
  UpdateState(_globalPose, _skinningMatrices, _skinningMatrixCount, _continuousFlag, clothScene)
  {
    if (this.clothingRes === null && this._resPath) this.Initialize();
    if (this.clothingRes !== null) this.clothingRes.IsGood(this);

    if (!this.isInScene && clothScene !== null)
    {
      this.AddToApexScene(clothScene);
    }
  }

  /**
   * Gathers the batches of a skinned object's garments for one batch list: each garment's APEX renderable dispatches
   * its render resources, and without APEX no garment has one (`GetApexRenderable`), so none is gathered.
   * Carbon Tr2Apex::ApexGatherBatches (Apex/Apex.cpp:615-678 at trinity dbc510a98~1), a method of APEX's module
   * object, which is not ported: a static here.
   *
   * @adapted no APEX: no garment has a renderable, so nothing is gathered
   * @param {Tr2ClothingActor[]} _clothMeshes The garments.
   * @param {ITriRenderBatchAccumulator} _batches The accumulator the batches are committed to.
   * @param {number} _batchType The `TriBatchType` being gathered.
   * @param {Tr2PerObjectData|null} _perObjectData The object's per-object data.
   * @param {number} _depth The transparent sort key, 0xffffffff for none.
   * @returns {void}
   */
  static gatherBatches(_clothMeshes, _batches, _batchType, _perObjectData, _depth)
  {
  }
}
