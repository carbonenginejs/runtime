// Removed from Carbon with APEX: its donor is at trinity dbc510a98~1, Apex/Tr2ClothingActor.h, .cpp, _Blue.cpp and Apex/Apex.cpp.
import { exposure as be } from "#be";
import { type } from "#schema";
import { blue } from "#blue";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import * as CcpLog from "#logging";
import { mat4 } from "#math/mat4";
import { TriBatchType } from "#consts/graphics";
import { IBlueAsyncResNotifyTarget } from "../../../blue/interfaces/IBlueAsyncResNotifyTarget.js";
import { CjsCharacterClothSolver } from "../../cloth/CjsCharacterClothSolver.js";
import { CjsCharacterClothLayout } from "../../cloth/CjsCharacterClothLayout.js";
import { Tr2PerAreaDataSkinned } from "./Tr2PerAreaDataSkinned.js";
import { Tr2RenderBatch } from "../../../trinity/core/batch/TriRenderBatch/Tr2RenderBatch.js";

/**
 * The simulated garment an actor makes when it enters a cloth scene with its resource loaded, standing where Carbon's
 * actor held its APEX clothing actor: the scene it is in; its grid's state (`CjsCharacterClothLayout`); its helper
 * joints, twelve floats a joint, each helper's particle and inverse bind frame; the inverse of the object's world
 * transform at the last update, which takes the joints back to the object's space; the resource's index of the bone the
 * targets lean toward and of each capsule end's bone; whether the last update continued the one before; the mesh it
 * draws (`Tr2ClothingActor.SetMesh`); and each drawn area's data.
 * @typedef {{ scene: CjsCharacterClothScene, layout: CjsCharacterClothLayout, joints: Float32Array, helpers: number[],
 *   bindInverse: mat4[], objectFromWorld: mat4, followBone: number, capsuleBones: Int32Array, continuous: boolean,
 *   mesh: ?Tr2Mesh, areaData: Map<object, Tr2PerAreaDataSkinned> }} CjsCharacterClothGarment
 */

/**
 * One garment simulated as cloth on a skinned object: `Tr2SkinnedObject.clothMeshes` holds it, its `UpdateBones`
 * hands it the pose each frame, and its `GetBatches` gathers the garment's batches. It loads its cloth data from
 * `resPath` (`Tr2ClothingRes`), enters its object's cloth scene when the object enters the interior scene, or at its
 * first update after that, and leaves it when it leaves the object's list. Each update it computes its grid's targets
 * from the palette, skinned by the grid's weights and leaning toward the follow bone, and its helper joints from them.
 *
 * Carbon removed the class with APEX in trinity dbc510a98. Its members and methods are those of
 * `Apex/Tr2ClothingActor.h` (:29-212), `.cpp` and `_Blue.cpp` (:48-314) at dbc510a98~1, where it wrapped an APEX
 * clothing actor made from a `Tr2ClothingRes`. Not ported: the morph-target members and `SetMorphResWeights`, wind,
 * `blendVelocity`, the LOD weights and solver parameters APEX read, `visualize` and `GetWorldBoundingBox`.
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
  /** Scratch: the batch each area is built into, which the accumulator's Commit copies. */
  static scratch = { batch_0: new Tr2RenderBatch() };

  /**
   * Carbon UpdateStateFlag (Apex/Tr2ClothingActor.h:48-52 at trinity dbc510a98~1): whether an update continues the last
   * one, or teleports the cloth to its skinned position.
   */
  static UpdateStateFlag = Object.freeze({
    IS_NOT_CONTINUOUS: 0,
    IS_CONTINUOUS: 1
  });

  /** The suffix the actor requests its cloth data with, as Carbon's did (Apex/Tr2ClothingActor.cpp:72 at trinity dbc510a98~1). */
  static resourceEx = "cloth";

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_resPath (std::string) [PERSISTONLY]: the cloth document's path; the `resPath` property sets it and loads it. */
  @type.string
  _resPath = "";

  /** m_clothingRes (Tr2ClothingResPtr) [READ]: the cloth data loaded from `resPath`. */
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
   * m_clothingActor (Apex/Tr2ClothingActor.h:156 at trinity dbc510a98~1): the simulated garment, made from the
   * clothing resource when the actor enters a scene with it loaded; null until then.
   *
   * @type {CjsCharacterClothGarment|null}
   * @carbon
   */
  _clothingActor = null;

  /**
   * m_boneMap (Apex/Tr2ClothingActor.h:171 at trinity dbc510a98~1): by the resource's bone index, the animation's.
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
   * The garment's mesh, skinned to the helper joints, which the simulated garment draws; set by whoever builds the
   * garment (`SetMesh`). Ours: Carbon's APEX asset carried its own render meshes.
   *
   * @type {Tr2Mesh|null}
   */
  _mesh = null;

  /**
   * The garment's mesh, or null.
   *
   * Ours; see `SetMesh`.
   * @returns {Tr2Mesh|null}
   */
  GetMesh()
  {
    return this._mesh;
  }

  /**
   * Sets the mesh the simulated garment draws: a mesh whose vertices are weighted to the cloth's helper joints, in the
   * document's vertex order.
   *
   * Ours: Carbon's APEX asset carried its own render meshes.
   * @param {Tr2Mesh|null} mesh The mesh.
   * @returns {void}
   */
  SetMesh(mesh)
  {
    this._mesh = mesh;
    if (this._clothingActor !== null) this._clothingActor.mesh = mesh;
  }

  /**
   * The cloth document's path.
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
   * @param {string} value The cloth document's path.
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
   * Sets the cloth document's path and loads it.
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
   * Lets go of the simulated garment and of the resource it held, and requests the resource at `resPath`, a `.json`
   * cloth document requested with `cloth`.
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
   * Holds a cloth resource handed in, in place of one loaded from `resPath`: a document a host built or holds, given
   * to `Tr2ClothingRes.SetAsset`. It lets go of the simulated garment and of the resource it held, as `Initialize`
   * does, and links the new one.
   *
   * Ours: Carbon's actor loaded its asset from its path only.
   * @param {Tr2ClothingRes|null} resource The resource.
   * @returns {void}
   */
  SetClothingRes(resource)
  {
    this.Cleanup();

    if (this.clothingRes !== null)
    {
      this.clothingRes.RemoveNotifyTarget(this);
    }

    this.clothingRes = resource;

    if (resource !== null)
    {
      resource.AddNotifyTarget(this);
    }
  }

  /**
   * Enters the cloth scene, and makes the simulated garment from the resource once it has loaded, in that scene: its
   * grid's state, its helper joints and each helper's inverse bind frame from the grid's bind positions.
   * Carbon Tr2ClothingActor::AddToApexScene (Apex/Tr2ClothingActor.cpp:82-198 at trinity dbc510a98~1).
   *
   * @adapted makes our garment's arrays where Carbon made an APEX clothing actor from the asset (cpp:110-197).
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

    // The actor counts as in the scene before its resource has loaded; its garment is made once the load has finished
    // (CE-398's fix in RebuildCachedData).
    this.isInScene = true;

    if (this.clothingRes === null) return;
    if (this.clothingRes.IsLoading()) return;

    const asset = this.clothingRes.GetAsset();
    if (asset === null)
    {
      CcpLog.CCP_LOGERR("Tr2ClothingActor::AddToApexScene: %s has no clothing asset", this._resPath);
      return;
    }

    this.Cleanup();

    const { columns, rows, positions, helpers } = asset;
    const bindInverse = helpers.map(() => mat4.create()); // alloc: once a garment, as Carbon allocates its bone array
    CjsCharacterClothSolver.bindInverses(positions, columns, rows, helpers, bindInverse);

    // The resource's index of each bone the garment reads, the follow bone and each capsule end's, all of which the
    // resource names.
    const names = [];
    for (let i = 0; i < this.clothingRes.GetNumBones(); i++) names.push(this.clothingRes.GetBoneName(i));
    const boneOf = name => names.indexOf(name);
    const capsuleBones = new Int32Array(2 * asset.capsules.length); // alloc: once a garment
    for (let c = 0; c < asset.capsules.length; c++)
    {
      capsuleBones[2 * c] = boneOf(asset.capsules[c].bones[0]);
      capsuleBones[2 * c + 1] = boneOf(asset.capsules[c].bones[1]);
    }

    this._lastBoundBoneList = null;
    this._clothingActor = {
      scene: clothScene,
      layout: CjsCharacterClothLayout.fromAsset(asset),
      joints: new Float32Array(12 * helpers.length), // alloc: once a garment
      helpers,
      bindInverse,
      objectFromWorld: mat4.create(), // alloc: once a garment
      followBone: boneOf(asset.followBone),
      capsuleBones,
      continuous: false,
      mesh: this._mesh,
      areaData: new Map() // alloc: once a garment
    };
    clothScene.AddActor(this);
  }

  /**
   * Lets go of the simulated garment and of its resource's owner link.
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
    if (this._clothingActor !== null) this._clothingActor.scene.RemoveActor(this);
    this._clothingActor = null;
  }

  /**
   * Before the resource reloads, lets go of the simulated garment.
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
   * When the resource has loaded, lets go of a simulated garment made from its earlier data and leaves the scene, so
   * the next update enters it again and makes the garment from the loaded data, as Carbon's comment intends.
   * Carbon Tr2ClothingActor::RebuildCachedData (Apex/Tr2ClothingActor.cpp:211-220 at trinity dbc510a98~1).
   *
   * Fix (Apex/Tr2ClothingActor.cpp:82-104, 211-220, 276-279 at trinity dbc510a98~1; Carbon known defect CE-398): Carbon
   * cleans up only a garment it made and leaves the actor counted in the scene, and UpdateState adds only an actor not
   * in one, so an actor that entered while its resource loaded, or whose resource reloads, is never made until it
   * leaves the scene and enters it again; the port takes the actor out of the scene whenever its resource rebuilds.
   *
   * @adapted the fix above: the actor leaves the scene, where Carbon leaves it counted in
   * @param {Tr2ClothingRes} _resource The resource.
   * @returns {void}
   * @carbon
   */
  RebuildCachedData(_resource)
  {
    if (this.isInScene)
    {
      this.Cleanup();
      this.isInScene = false;
    }
  }

  /**
   * Lets go of the resource for good: the simulated garment, the slot, so the next update requests it again from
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
   * The simulated garment, which draws the actor.
   * Carbon Tr2ClothingActor::GetApexRenderable (Apex/Tr2ClothingActor.cpp:253-256 at trinity dbc510a98~1).
   *
   * @implemented
   * @returns {CjsCharacterClothGarment|null} The simulated garment, or null when none is made.
   * @carbon
   */
  GetApexRenderable()
  {
    return this._clothingActor;
  }

  /**
   * Maps the animation's bones to the resource's, again when the bone list changed or `forceRebind` is set.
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
   * Hands the frame's pose to the simulated garment, first entering the scene it is given when it is in none: each
   * particle's target is its bind position skinned by its four bones, leaned by its follow toward the follow bone's
   * rigid move, and each capsule end is its bone's move of its bind position, both then placed in the world by the
   * object's transform, which the garment keeps inverted to take its joints back to the object's space. The cloth scene
   * steps the garment and computes its helper joints (`CjsCharacterClothScene.PostUpdate`). Then the reset flag clears.
   * Carbon Tr2ClothingActor::UpdateState (Apex/Tr2ClothingActor.cpp:276-361 at trinity dbc510a98~1), which handed
   * APEX's actor the world transform with the palette (cpp:313, 354-358).
   *
   * @adapted computes the targets and capsule ends where Carbon converted the palette for APEX's actor (cpp:296-360),
   *   and first renews its resource's owner link, requesting the resource again when resMan let it go, which Carbon,
   *   never expiring a resource, lacks.
   * @param {mat4} globalPose The object's world transform.
   * @param {Float32Array} skinningMatrices The frame's 3x4 skinning palette, twelve floats a bone.
   * @param {number} _skinningMatrixCount How many bones the palette holds.
   * @param {number} continuousFlag A `Tr2ClothingActor.UpdateStateFlag`.
   * @param {CjsCharacterClothScene|null} clothScene The cloth scene, or null.
   * @returns {void}
   * @carbon
   */
  UpdateState(globalPose, skinningMatrices, _skinningMatrixCount, continuousFlag, clothScene)
  {
    if (this.clothingRes === null && this._resPath) this.Initialize();
    if (this.clothingRes !== null) this.clothingRes.IsGood(this);

    if (!this.isInScene && clothScene !== null)
    {
      this.AddToApexScene(clothScene);
    }

    const garment = this._clothingActor;
    if (garment === null)
    {
      return;
    }

    // The targets: skinned, leaned toward the follow bone's rigid move, then placed in the world.
    const asset = this.clothingRes.GetAsset();
    const positions = asset.positions, skinIndices = asset.skinIndices, skinWeights = asset.skinWeights, follow = asset.follow;
    const layout = garment.layout, targets = layout.target;
    const pal = skinningMatrices, map = this._boneMap, f = 12 * map[garment.followBone], g = globalPose;
    for (let i = 0, p = 0; p < targets.length; i++, p += 3)
    {
      const x = positions[p], y = positions[p + 1], z = positions[p + 2];
      let sx = 0, sy = 0, sz = 0;
      for (let c = 0; c < 4; c++)
      {
        const w = skinWeights[4 * i + c];
        if (w === 0) continue;
        const o = 12 * map[skinIndices[4 * i + c]];
        sx += w * (x * pal[o] + y * pal[o + 1] + z * pal[o + 2] + pal[o + 3]);
        sy += w * (x * pal[o + 4] + y * pal[o + 5] + z * pal[o + 6] + pal[o + 7]);
        sz += w * (x * pal[o + 8] + y * pal[o + 9] + z * pal[o + 10] + pal[o + 11]);
      }
      const lean = follow[i];
      const ox = sx + lean * (x * pal[f] + y * pal[f + 1] + z * pal[f + 2] + pal[f + 3] - sx);
      const oy = sy + lean * (x * pal[f + 4] + y * pal[f + 5] + z * pal[f + 6] + pal[f + 7] - sy);
      const oz = sz + lean * (x * pal[f + 8] + y * pal[f + 9] + z * pal[f + 10] + pal[f + 11] - sz);
      targets[p] = ox * g[0] + oy * g[4] + oz * g[8] + g[12];
      targets[p + 1] = ox * g[1] + oy * g[5] + oz * g[9] + g[13];
      targets[p + 2] = ox * g[2] + oy * g[6] + oz * g[10] + g[14];
    }

    // The capsules: each end's bind position moved by its bone and placed in the world, and its radius.
    const capsules = asset.capsules, ends = layout.capsules, bones = garment.capsuleBones;
    for (let c = 0; c < capsules.length; c++)
    {
      const bind = capsules[c].ends, radii = capsules[c].radii, k = 8 * c;
      for (let e = 0; e < 2; e++)
      {
        const o = 12 * map[bones[2 * c + e]], x = bind[3 * e], y = bind[3 * e + 1], z = bind[3 * e + 2], at = k + 4 * e;
        const ox = x * pal[o] + y * pal[o + 1] + z * pal[o + 2] + pal[o + 3];
        const oy = x * pal[o + 4] + y * pal[o + 5] + z * pal[o + 6] + pal[o + 7];
        const oz = x * pal[o + 8] + y * pal[o + 9] + z * pal[o + 10] + pal[o + 11];
        ends[at] = ox * g[0] + oy * g[4] + oz * g[8] + g[12];
        ends[at + 1] = ox * g[1] + oy * g[5] + oz * g[9] + g[13];
        ends[at + 2] = ox * g[2] + oy * g[6] + oz * g[10] + g[14];
        ends[at + 3] = radii[e];
      }
    }
    mat4.invert(garment.objectFromWorld, globalPose);

    garment.continuous = !this.resetCloth && continuousFlag === Tr2ClothingActor.UpdateStateFlag.IS_CONTINUOUS;
    this.resetCloth = false;
  }

  /**
   * Which of a garment's mesh areas draw in one batch list, or null when the garment draws nothing there. The depth and
   * pre-pass lists draw a garment that has an effect for them, Carbon's choice in Tr2Apex::ApexGatherBatches
   * (Apex/Apex.cpp:626-660 at trinity dbc510a98~1); the decal and decal pre-pass lists draw those that do not use
   * transparent batches, with the mesh's opaque areas, the transparent list those that do. Each list's areas are its
   * own otherwise.
   *
   * @adapted a list of areas where Carbon chose the list's effect: each garment area draws with its own effect, so the
   *   effects only decide which lists draw.
   * @param {Tr2ClothingActor} actor The garment.
   * @param {number} batchType The `TriBatchType` being gathered.
   * @returns {number|null} The `TriBatchType` of the areas drawn, or null.
   */
  static areaList(actor, batchType)
  {
    if (batchType === TriBatchType.TRIBATCHTYPE_DEPTHNORMAL)
    {
      return actor.depthNormalEffect === null || actor.depthNormalEffect.GetShaderStateInterface() === null ? null : batchType;
    }
    if (batchType === TriBatchType.TRIBATCHTYPE_DEPTH)
    {
      return actor.depthEffect === null || actor.depthEffect.GetShaderStateInterface() === null ? null : batchType;
    }
    if (batchType === TriBatchType.TRIBATCHTYPE_DECAL || batchType === TriBatchType.TRIBATCHTYPE_DECAL_PREPASS)
    {
      return actor.useTransparentBatches ? null : TriBatchType.TRIBATCHTYPE_OPAQUE;
    }
    if (batchType === TriBatchType.TRIBATCHTYPE_TRANSPARENT && !actor.useTransparentBatches) return null;
    return batchType;
  }

  /**
   * Gathers the batches of a skinned object's garments for one batch list, each garment's areas for it
   * (`areaList`). Carbon Tr2Apex::ApexGatherBatches (Apex/Apex.cpp:615-678 at trinity dbc510a98~1), a method of APEX's
   * module object, which is not ported: a static here.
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
      const list = Tr2ClothingActor.areaList(actor, batchType);
      if (list === null) continue;

      const renderable = actor.GetApexRenderable();
      if (renderable !== null)
      {
        Tr2ClothingActor.renderResource(renderable, batches, list, perObjectData, depth);
      }
    }
  }

  /**
   * Commits a simulated garment's batches: each of its mesh's areas of one list (`areaList`), skinned with the helper
   * joints in area data of its own, at the transparent depth. Nothing without a mesh or per-object data, as Carbon draws
   * nothing without them.
   * Carbon Tr2ApexRenderer::renderResource (Apex/Tr2ApexRenderer.cpp:1060-1107 at trinity dbc510a98~1), which APEX called
   * for each of the garment's meshes from `dispatchRenderResources` (Apex.cpp:662-671); its skinned branch
   * (cpp:1080-1101) set the area data's joints from the garment's bones and committed the mesh with the list's effect.
   *
   * @adapted each area draws with its own effect, as a garment mesh's areas each carry one, so it takes the areas' list
   *   in place of the list's effects (`areaList`). Each area keeps one area data from frame to frame, as
   *   `Tr2IntSkinnedObject.GetBatches` does, where Carbon allocates one from the accumulator per commit.
   * @param {CjsCharacterClothGarment} renderable The simulated garment.
   * @param {ITriRenderBatchAccumulator} batches The accumulator.
   * @param {number} list The `TriBatchType` of the areas drawn (`areaList`).
   * @param {Tr2PerObjectDataSkinned|null} perObjectData The object's per-object data.
   * @param {number} depth The transparent sort key.
   * @returns {void}
   */
  static renderResource(renderable, batches, list, perObjectData, depth)
  {
    const mesh = renderable.mesh;
    if (mesh === null || perObjectData === null) return;

    const areas = mesh.GetAreas(list);
    if (!areas) return;
    const geometry = mesh.GetGeometryResource();
    if (!geometry || !geometry.IsGood()) return;
    const meshIndex = mesh.GetMeshIndex();
    const lod = geometry.GetMeshLod__LodIndex(meshIndex, 0);
    // The morph step allocated the mesh's geometry when it baked it (`CjsAvatarBuildMorph.bakeMesh`).
    if (!lod || !lod.allocationsValid) return;

    const joints = renderable.joints, count = joints.length / 12;
    for (let areaIndex = 0; areaIndex < areas.length; areaIndex++)
    {
      const area = areas[areaIndex];
      if (!area.GetDisplay() || !area.GetMaterialInterface()) continue;
      let data = renderable.areaData.get(area);
      if (data === undefined) renderable.areaData.set(area, data = new Tr2PerAreaDataSkinned()); // alloc: once an area
      data.SetPickingPointer(perObjectData.GetPickingPointer());
      data.SetUserData(perObjectData.GetUserData());
      data.SetJointCount(count);
      for (let joint = 0; joint < count; joint++) data.SetJointTransform(joint, joints, 12 * joint);
      data.SetPerObjectData(perObjectData);
      const batch = mesh.CreateGeometryBatch(geometry, area, data, false, lod, Tr2ClothingActor.scratch.batch_0);
      if (batch)
      {
        batch.depth = depth;
        batches.Commit(batch);
      }
    }
  }
}
