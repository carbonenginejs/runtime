import { BlueList } from "#blue";
import { meta, type } from "#schema";
import { mat4 } from "#math/mat4";
import { sph3 } from "#math/sph3";
import { vec3 } from "#math/vec3";
import * as CcpLog from "#logging";
import { IEveSpaceObject2 } from "../../trinity/eve/IEveSpaceObject2.js";
import { ITr2InteriorDynamic } from "../trinity/interior/ITr2InteriorDynamic.js";
import { CjsAvatar } from "../avatar/CjsAvatar.js";
import { CjsSpaceInteriorCell } from "./CjsSpaceInteriorCell.js";
import { CjsSpaceInteriorDynamicRenderable } from "./CjsSpaceInteriorDynamicRenderable.js";

/**
 * Characters and Incarna cells in a space scene: an `IEveSpaceObject2` that sits in `EveSpaceScene.objects` and holds
 * dynamics (avatars) and cells as `Tr2InteriorScene` holds them. It updates them in the interior scene's order, culls
 * them against the space scene's frustum, and hands the scene the visible statics and, for each visible dynamic, the
 * renderable it holds for it, so their batches join the space scene's own lists. It sits at the origin: its
 * local-to-world transform is the identity, and its members are placed in space coordinates.
 *
 * As `EveSwarm` holds one `EveSwarmRenderable` per member and hands the scene those rather than the members
 * (EveSwarm.cpp:916-926, :1000-1014), it holds one `CjsSpaceInteriorDynamicRenderable` per dynamic, made in
 * `AddDynamic` and dropped in `RemoveDynamic`. That renderable draws its character with the space per-object data the
 * V5 entries read, which the holder advances once a frame after updating its dynamics, and commits each character's
 * transparent batches in the Incarna order (Tr2InteriorScene.cpp:609-632).
 *
 * It supplies its characters V5 scene inputs, so each draws on its catalogue's V5 entries: `AddDynamic` hands a
 * dynamic `CjsAvatar.SceneInputs.SCENE_INPUTS_V5`, as a parent hands its child its inputs (`EveChildUpdateParams`,
 * EveSpaceObject2.cpp:580-601), and `RemoveDynamic` hands back the interior scene's default. `Tr2InteriorScene` hands
 * nothing, so its characters keep their shipped effects.
 *
 * Everything else is `IEveSpaceObject2`'s default.
 *
 * Ours: Carbon has no interior in space.
 *
 * Modelled on: EveTransform (trinity/trinity/Eve/EveTransform.h:33-42)
 * Modelled on: Tr2InteriorScene (trinity/trinity/Interior/Tr2InteriorScene.h:45-53)
 */
@meta.define({
  name: "CjsSpaceInterior",
  inherit: [ IEveSpaceObject2 ],
  interfaces: [ IEveSpaceObject2 ],
  members: [
    [ meta.ATTR, "dynamics", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "cells", meta.READWRITE | meta.PERSIST ],
    [ meta.METHOD, "AddDynamic", meta.WRAP ],
    [ meta.METHOD, "RemoveDynamic", meta.WRAP ]
  ]
})
export class CjsSpaceInterior extends IEveSpaceObject2
{

  /** The dynamic objects (avatars) it holds, as `Tr2InteriorScene.dynamics` (Tr2InteriorScene_Blue.cpp:337). */
  @type.list("ITr2InteriorDynamic")
  dynamics = new BlueList();

  /** The cells it holds, as `Tr2InteriorScene.cells`; placeholders until our own cell class exists. */
  @type.list("CjsSpaceInteriorCell")
  cells = new BlueList();

  /** One renderable per dynamic, in the order of `dynamics`, as `EveSwarm::m_renderables` (EveSwarm.h:275). */
  @type.list("CjsSpaceInteriorDynamicRenderable")
  renderables = new BlueList();

  /**
   * The statics, and the dynamics' renderables, that `UpdateVisibility` found in the frustum, which
   * `GetRenderables__Impostors` hands out.
   */
  _visibleObjects = [];

  /**
   * Adds a dynamic once. Modelled on: Tr2InteriorScene::AddDynamic (Tr2InteriorScene.cpp:995-1015). Its renderable is
   * made and bound as `EveSwarm::AddSwarmer` makes one per vehicle (EveSwarm.cpp:916-926), and it is handed the V5 scene
   * inputs the interior supplies (`CjsAvatar.sceneInputs`).
   *
   * @adapted there is no physics scene in space, so the dynamic is not added to one (`AddToScene`) and there is no
   *   pending-load list.
   * @adapted the dynamic is handed V5 scene inputs; Tr2InteriorScene hands none, as its characters read the interior's.
   * @param {ITr2InteriorDynamic|null} dynamic The dynamic to add.
   * @returns {void}
   */
  AddDynamic(dynamic)
  {
    if (!dynamic)
    {
      CcpLog.CCP_LOGERR("Attempt to add NULL dynamic to space interior!");
      return;
    }

    if (this.dynamics.FindKey(dynamic) !== -1) return;

    this.dynamics.Insert(-1, dynamic);
    dynamic.sceneInputs = CjsAvatar.SceneInputs.SCENE_INPUTS_V5;
    const renderable = new CjsSpaceInteriorDynamicRenderable();
    renderable.InitializeRenderable(dynamic);
    this.renderables.Append(renderable);
  }

  /**
   * Removes a dynamic it holds. Modelled on: Tr2InteriorScene::RemoveDynamic (Tr2InteriorScene.cpp:1026-1046). Its
   * renderable is unbound and dropped as `EveSwarm::RemoveSwarmer` drops a vehicle's (EveSwarm.cpp:958-965), and it is
   * handed back the interior scene's inputs, which `Tr2InteriorScene` leaves.
   *
   * @adapted there is no physics scene in space, so the dynamic leaves none (`RemoveFromScene`) and there is no
   *   pending-load list.
   * @adapted the dynamic is handed back the interior's scene inputs, the default Tr2InteriorScene leaves.
   * @param {ITr2InteriorDynamic|null} dynamic The dynamic to remove.
   * @returns {void}
   */
  RemoveDynamic(dynamic)
  {
    const index = this.dynamics.FindKey(dynamic);
    if (index === -1)
    {
      CcpLog.CCP_LOG("CjsSpaceInterior::RemoveDynamic() - interiorDynamic not found in the space interior!");
      return;
    }

    this.dynamics.Remove(index);
    dynamic.sceneInputs = CjsAvatar.SceneInputs.SCENE_INPUTS_INTERIOR;
    const renderable = this.renderables[index];
    renderable.InitializeRenderable(null);
    this.renderables.DestructItem(renderable);
  }

  /**
   * Updates the cells and dynamics in the Incarna `Tr2InteriorScene::Update`'s order (Interior/Tr2InteriorScene.cpp:
   * 309-442 at trinity 24d033fa~1): each cell's box (:357-364), each cell's statics and maps (:393-400), every
   * dynamic's pre-physics update (:402-410), then every dynamic's post-physics update (:418-427), with no physics scene
   * as `Tr2SkinnedObject::SetLOD` passes none (Tr2SkinnedObject.cpp:804). The time is the update context's, as
   * `EveTransform::UpdateAsyncronous` takes it (EveTransform.cpp:118).
   *
   * @adapted writes none of the interior scene's globals (sun, ambient, eye position), as the space scene owns the
   *   frame; there are no curve sets, lights, pending loads or cell membership tests, and no once-per-time guard
   *   (Tr2InteriorScene.cpp:405-409), as the space scene updates each object once a frame. Each renderable then takes
   *   its posed dynamic, so the frame's passes share one pair of poses.
   * @param {object} updateContext The frame's EveUpdateContext.
   * @returns {void}
   */
  UpdateSyncronous(updateContext)
  {
    const simTime = updateContext.GetTime();
    const cells = this.cells, dynamics = this.dynamics;

    for (let i = 0; i < cells.length; i++) cells[i].UpdateBoundingBox();
    for (let i = 0; i < cells.length; i++) cells[i].Update(simTime);

    for (let i = 0; i < dynamics.length; i++) dynamics[i].PrePhysicsUpdate(simTime);
    for (let i = 0; i < dynamics.length; i++) dynamics[i].PostPhysicsUpdate(simTime, null);

    // Ours: each renderable takes the posed dynamic under this object's world transform, once a frame for all passes.
    const { mat4_0 } = CjsSpaceInterior.scratch, renderables = this.renderables;
    this.GetLocalToWorldTransform(mat4_0);
    for (let i = 0; i < renderables.length; i++) renderables[i].Update(mat4_0);
  }

  /**
   * Does nothing: all of its update is synchronous.
   *
   * @param {object} _updateContext The frame's EveUpdateContext.
   * @returns {void}
   */
  UpdateAsyncronous(_updateContext)
  {
  }

  /**
   * Picks each dynamic's model for the frame, then keeps what is in the frustum: each cell's statics, then each
   * dynamic (its renderable), as `Tr2InteriorScene::VisibilityQuery` and `ResolveVisibility` do
   * (Tr2InteriorScene.cpp:507-581; the statics first at trinity 24d033fa~1, Interior/Tr2InteriorScene.cpp:576-626).
   * The frustum is the update context's, as `EveTransform::UpdateVisibility` takes it (EveTransform.cpp:302-368).
   *
   * @adapted one frustum, the space scene's, serves the LOD choice and the test; the interior scene derives each from
   *   the renderer's view and projection.
   * @param {object} updateContext The frame's EveUpdateContext.
   * @param {mat4} _parentTransform The parent's world transform; unused, as the interior sits at the origin.
   * @returns {void}
   */
  UpdateVisibility(updateContext, _parentTransform)
  {
    const frustum = updateContext.GetFrustum();
    const cells = this.cells, dynamics = this.dynamics, visible = this._visibleObjects;
    const mat4_0 = CjsSpaceInterior.scratch.mat4_0;

    for (let i = 0; i < dynamics.length; i++) dynamics[i].SetLOD(frustum);

    visible.length = 0;
    for (let i = 0; i < cells.length; i++)
    {
      const statics = cells[i].statics;
      for (let j = 0; j < statics.length; j++)
      {
        if (statics[j].IsInFrustum(frustum, mat4_0)) visible.push(statics[j]);
      }
    }
    for (let i = 0; i < dynamics.length; i++)
    {
      if (dynamics[i].IsInFrustum(frustum, mat4_0)) visible.push(this.renderables[i]);
    }
  }

  /**
   * Appends the statics and the dynamics' renderables that `UpdateVisibility` kept, as `EveTransform::GetRenderables`
   * pushes what it draws (EveTransform.cpp:272-300).
   *
   * @param {Array} out Collected renderables.
   * @param {object|null} _impostors The impostor manager; unused, as nothing here is impostored.
   * @returns {Array} out
   */
  GetRenderables__Impostors(out, _impostors)
  {
    const visible = this._visibleObjects;
    for (let i = 0; i < visible.length; i++) out.push(visible[i]);
    return out;
  }

  /**
   * Writes the union of its members' world boxes: each cell's box (the union of its statics', in world space as a
   * cell has no transform) and each dynamic's world box. Local and world space are the same, the transform being
   * the identity. Modelled on: EveTransform::GetLocalBoundingBox (EveTransform.cpp:375-383).
   *
   * @param {vec3} min Receives the minimum corner.
   * @param {vec3} max Receives the maximum corner.
   * @returns {boolean} Whether any member has a box.
   */
  GetLocalBoundingBox(min, max)
  {
    const scratch = CjsSpaceInterior.scratch;
    const vec3_0 = scratch.vec3_0, vec3_1 = scratch.vec3_1, vec3_2 = scratch.vec3_2, vec3_3 = scratch.vec3_3;
    const cells = this.cells, dynamics = this.dynamics;
    let valid = false;

    vec3.set(vec3_2, Infinity, Infinity, Infinity);
    vec3.set(vec3_3, -Infinity, -Infinity, -Infinity);
    for (let i = 0; i < cells.length; i++)
    {
      if (!cells[i].GetBoundingBox(vec3_0, vec3_1)) continue;
      vec3.min(vec3_2, vec3_2, vec3_0);
      vec3.max(vec3_3, vec3_3, vec3_1);
      valid = true;
    }
    for (let i = 0; i < dynamics.length; i++)
    {
      if (!dynamics[i].GetWorldBoundingBox(vec3_0, vec3_1)) continue;
      vec3.min(vec3_2, vec3_2, vec3_0);
      vec3.max(vec3_3, vec3_3, vec3_1);
      valid = true;
    }

    if (!valid) return false;
    vec3.copy(min, vec3_2);
    vec3.copy(max, vec3_3);
    return true;
  }

  /**
   * Writes the sphere around its members' box, as `EveTransform::GetBoundingSphere` makes one from its box
   * (EveTransform.cpp:402-433, `BoundingSphereFromBox`, Utilities/BoundingSphere.cpp:182-197); the query changes
   * nothing, as every member is in the box.
   *
   * @param {vec4} sphere Receives centre xyz and radius w.
   * @param {number} [_query] A BoundingSphereQuery.
   * @returns {boolean} Whether any member has a box.
   */
  GetBoundingSphere(sphere, _query)
  {
    const scratch = CjsSpaceInterior.scratch, vec3_4 = scratch.vec3_4, vec3_5 = scratch.vec3_5;
    if (!this.GetLocalBoundingBox(vec3_4, vec3_5)) return false;
    sph3.fromBounds(sphere, vec3_4, vec3_5);
    return true;
  }

  /**
   * Writes the model centre: the centre of its members' box, or the origin when no member has one. Modelled on:
   * EveEffectRoot2::UpdateModelCenterWorldPosition (EveEffectRoot2.cpp:403-412), its bounds' centre.
   *
   * @adapted nothing is updated: the interior has no ball or curves to move it.
   * @param {vec3} position Receives the position.
   * @param {number} _time Blue time in ticks.
   * @returns {void}
   */
  UpdateModelCenterWorldPosition(position, _time)
  {
    this.GetModelCenterWorldPosition(position);
  }

  /**
   * Writes the model centre: the centre of its members' box, or the origin, the identity transform's translation,
   * when no member has one. Modelled on: EveEffectRoot2::GetModelCenterWorldPosition
   * (EveEffectRoot2.cpp:414-418), its bounds' centre.
   *
   * @param {vec3} position Receives the position.
   * @returns {void}
   */
  GetModelCenterWorldPosition(position)
  {
    const scratch = CjsSpaceInterior.scratch, vec3_4 = scratch.vec3_4, vec3_5 = scratch.vec3_5;
    if (!this.GetLocalBoundingBox(vec3_4, vec3_5))
    {
      vec3.set(position, 0, 0, 0);
      return;
    }
    vec3.add(vec3_4, vec3_4, vec3_5);
    vec3.scale(position, vec3_4, 0.5);
  }

  /**
   * Writes the identity: the interior sits at the origin. Modelled on: EveTransform::GetLocalToWorldTransform
   * (EveTransform.h:65-68).
   *
   * @param {mat4} transform Receives the matrix.
   * @returns {void}
   */
  GetLocalToWorldTransform(transform)
  {
    mat4.identity(transform);
  }

  /** Scratch slots, written before they are read. */
  static scratch = {
    mat4_0: mat4.create(),
    vec3_0: vec3.create(),
    vec3_1: vec3.create(),
    vec3_2: vec3.create(),
    vec3_3: vec3.create(),
    vec3_4: vec3.create(),
    vec3_5: vec3.create()
  };
}
