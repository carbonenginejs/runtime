// Source: trinity/trinity/Apex/Tr2ClothingActor.h, .cpp, _Blue.cpp and Apex/Apex.cpp at trinity dbc510a98~1
import { exposure as be } from "#be";
import { type } from "#schema";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import * as CcpLog from "#logging";
import { TriBatchType } from "#consts/graphics";

/**
 * One garment simulated as cloth on a skinned object: `Tr2SkinnedObject.clothMeshes` holds it, its `UpdateBones`
 * hands it the pose each frame, and its `GetBatches` gathers the garment's batches. It enters its object's cloth scene
 * when the object enters the interior scene, or at its first update after that, and leaves it when it leaves the
 * object's list.
 *
 * Carbon removed the class with APEX in trinity dbc510a98. Its members and methods are those of
 * `Apex/Tr2ClothingActor.h` (:29-212), `.cpp` and `_Blue.cpp` (:48-314) at dbc510a98~1, where it wrapped an APEX
 * clothing actor made from a `Tr2ClothingRes`. Not ported: the morph-target members and `SetMorphResWeights`, wind,
 * `blendVelocity`, the LOD weights and solver parameters APEX read, `visualize` and `GetWorldBoundingBox`.
 */
@be.define({
  name: "Tr2ClothingActor",
  // Apex/Tr2ClothingActor.h:29-31 at trinity dbc510a98~1: the C++ base list, in Carbon's order; IBlueAsyncResNotifyTarget comes
  // with the clothing resource.
  inherit: [ IInitialize ],
  // Apex/Tr2ClothingActor_Blue.cpp:50-51 at trinity dbc510a98~1.
  interfaces: [ IInitialize ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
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
   * Carbon UpdateStateFlag (Apex/Tr2ClothingActor.h:48-52 at trinity dbc510a98~1): whether an update continues the last one, or
   * teleports the cloth to its skinned position.
   */
  static UpdateStateFlag = Object.freeze({
    IS_NOT_CONTINUOUS: 0,
    IS_CONTINUOUS: 1
  });

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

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

  /**
   * m_isInScene (bool) [READ]: added to a cloth scene. An actor may enter before its resource has loaded, and its
   * simulated garment is made once it has.
   */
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
   * m_clothingActor (Apex/Tr2ClothingActor.h:156 at trinity dbc510a98~1): the simulated garment, made from the clothing resource
   * when the actor enters a scene. Null: the clothing resource is not ported, so none is made.
   *
   * @carbon
   */
  _clothingActor = null;

  /**
   * Carbon Tr2ClothingActor::Initialize (Apex/Tr2ClothingActor.cpp:62-80 at trinity dbc510a98~1).
   *
   * @adapted requests no clothing resource: Tr2ClothingRes is not ported.
   * @returns {boolean} True.
   * @carbon
   */
  Initialize()
  {
    this.Cleanup();
    return true;
  }

  /**
   * Enters the cloth scene.
   * Carbon Tr2ClothingActor::AddToApexScene (Apex/Tr2ClothingActor.cpp:82-198 at trinity dbc510a98~1).
   *
   * @adapted makes no simulated garment (cpp:93-197): it is made from the clothing resource, which is not ported.
   * @param {CjsCharacterClothScene|null} clothScene The cloth scene; null logs an error and adds nothing.
   * @returns {void}
   * @carbon
   */
  AddToApexScene(clothScene)
  {
    if (clothScene === null)
    {
      CcpLog.CCP_LOGERR("AddToApexScene: null scene");
      return;
    }

    this.isInScene = true;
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
   * Lets go of the simulated garment.
   * Carbon Tr2ClothingActor::Cleanup (Apex/Tr2ClothingActor.cpp:233-251 at trinity dbc510a98~1), which releases it,
   * delaying the release while a simulation runs, and frees its bone array.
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
   * The simulated garment, which draws the actor.
   * Carbon Tr2ClothingActor::GetApexRenderable (Apex/Tr2ClothingActor.cpp:253-256 at trinity dbc510a98~1).
   *
   * @implemented
   * @returns {object|null} The simulated garment, or null when none is made.
   * @carbon
   */
  GetApexRenderable()
  {
    return this._clothingActor;
  }

  /**
   * Maps the animation's bones to the garment's, again when the bone list changed or `forceRebind` is set.
   * Carbon Tr2ClothingActor::BindToRig (Apex/Tr2ClothingActor.cpp:363-370 at trinity dbc510a98~1).
   *
   * @adapted binds nothing: the garment's bones come from the clothing resource, which is not ported.
   * @param {string[]} _boneList The animation's bone names.
   * @param {number} _numBones How many there are.
   * @param {boolean} _forceRebind Binds again with an unchanged list.
   * @returns {void}
   * @carbon
   */
  BindToRig(_boneList, _numBones, _forceRebind) {}

  /**
   * Hands the frame's pose to the simulated garment, first entering the scene it is given when it is in none.
   * Carbon Tr2ClothingActor::UpdateState (Apex/Tr2ClothingActor.cpp:276-361 at trinity dbc510a98~1).
   *
   * @adapted hands nothing over (cpp:283-360): no simulated garment is made, so it stops at Carbon's check for one.
   * @param {mat4} _globalPose The object's world transform.
   * @param {Float32Array} _skinningMatrices The frame's 3x4 skinning palette, twelve floats a bone.
   * @param {number} _skinningMatrixCount How many bones the palette holds.
   * @param {number} _continuousFlag A `Tr2ClothingActor.UpdateStateFlag`.
   * @param {CjsCharacterClothScene|null} clothScene The cloth scene, or null.
   * @returns {void}
   * @carbon
   */
  UpdateState(_globalPose, _skinningMatrices, _skinningMatrixCount, _continuousFlag, clothScene)
  {
    if (!this.isInScene && clothScene !== null)
    {
      this.AddToApexScene(clothScene);
    }
  }

  /**
   * Gathers the batches of a skinned object's garments for one batch list: the depth and pre-pass lists draw each
   * garment that has an effect for them; the decal and decal pre-pass lists draw those that do not use transparent
   * batches, the transparent list those that do.
   * Carbon Tr2Apex::ApexGatherBatches (Apex/Apex.cpp:615-678 at trinity dbc510a98~1), a method of APEX's module object,
   * which is not ported: a static here.
   *
   * @adapted draws every garment: Carbon's `apexVisualizeOnly` debug setting (Apex.cpp:37-38, :662), which draws
   *   none, is not ported.
   * @param {Tr2ClothingActor[]} clothMeshes The garments.
   * @param {ITriRenderBatchAccumulator} batches The accumulator the batches are committed to.
   * @param {number} batchType The `TriBatchType` being gathered.
   * @param {Tr2PerObjectData|null} perObjectData The object's per-object data.
   * @param {number} depth The transparent sort key, 0xffffffff for none.
   * @returns {void}
   */
  static gatherBatches(clothMeshes, batches, batchType, perObjectData, depth)
  {
    for (let i = 0; i < clothMeshes.length; i++)
    {
      const actor = clothMeshes[i];
      let effect, reversedEffect;

      if (batchType === TriBatchType.TRIBATCHTYPE_DEPTHNORMAL)
      {
        if (actor.depthNormalEffect === null || actor.depthNormalEffect.GetShaderStateInterface() === null)
        {
          continue;
        }
        effect = actor.depthNormalEffect;
        reversedEffect = actor.depthNormalEffectReversed;
      }
      else if (batchType === TriBatchType.TRIBATCHTYPE_DEPTH)
      {
        if (actor.depthEffect === null || actor.depthEffect.GetShaderStateInterface() === null)
        {
          continue;
        }
        effect = actor.depthEffect;
        reversedEffect = actor.depthEffectReversed;
      }
      else
      {
        if ((batchType === TriBatchType.TRIBATCHTYPE_DECAL || batchType === TriBatchType.TRIBATCHTYPE_DECAL_PREPASS) && actor.useTransparentBatches)
        {
          continue;
        }
        if (batchType === TriBatchType.TRIBATCHTYPE_TRANSPARENT && !actor.useTransparentBatches)
        {
          continue;
        }
        effect = actor.effect;
        reversedEffect = actor.effectReversed;
      }

      const renderable = actor.GetApexRenderable();
      if (renderable !== null)
      {
        Tr2ClothingActor.renderResource(renderable, batches, perObjectData, effect, reversedEffect, depth);
      }
    }
  }

  /**
   * Commits a simulated garment's batches: its skinned area data with its joints, then a batch for each effect.
   * Carbon Tr2ApexRenderer::renderResource (Apex/Tr2ApexRenderer.cpp:1060-1107 at trinity dbc510a98~1), which APEX called
   * for each of the garment's meshes from `dispatchRenderResources` (Apex.cpp:662-671).
   *
   * @notImplemented no simulated garment is made, so there is none to draw.
   * @param {object} _renderable The simulated garment.
   * @param {ITriRenderBatchAccumulator} _batches The accumulator.
   * @param {Tr2PerObjectData|null} _perObjectData The object's per-object data.
   * @param {Tr2Material|null} _effect The effect for the list.
   * @param {Tr2Material|null} _reversedEffect The reversed-order effect for the list.
   * @param {number} _depth The transparent sort key.
   * @returns {void}
   */
  static renderResource(_renderable, _batches, _perObjectData, _effect, _reversedEffect, _depth)
  {
    throw new Error("Tr2ClothingActor.renderResource is not implemented in CarbonEngineJS.");
  }
}
