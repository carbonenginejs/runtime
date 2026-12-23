
import { exposure as be } from "#be";
// Source: trinity/trinity/Tr2PrimitiveSet.h
// Source: trinity/trinity/Tr2PrimitiveSet.cpp
// Source: trinity/trinity/Tr2PrimitiveSet_Blue.cpp
// Hand-maintained from Carbon source, promoted out of generated intake.
import { meta, type, SettingCategory } from "#schema";
import { INotify, IsMatch } from "#blue";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { TriBatchType } from "#consts/graphics";
import { Tr2PickType } from "#consts/graphics/tr2PickType";
import { Tr2Renderer } from "../Tr2Renderer.js";
import { Tr2PerObjectDataStandard } from "../rawData/perObjectData/Tr2PerObjectDataStandard.js";
import { vec4 } from "#math/vec4";
import { ITr2Renderable } from "../ITr2Renderable.js";
import { ITr2Pickable } from "../ITr2Pickable.js";

/**
 * A drawable set of primitives with a world transform, sort value and bounding sphere.
 *
 * @abstract
 */
@be.define({
  name: "Tr2PrimitiveSet",
  abstract: true,
  // Tr2PrimitiveSet.h:19-22: the C++ base list, in Carbon's order.
  inherit: [ ITr2Renderable, ITr2Pickable, INotify ],
  // Tr2PrimitiveSet_Blue.cpp:10-30, in Carbon's order.
  interfaces: [ ITr2Renderable, ITr2Pickable, INotify ],
  members: [
    [ be.ATTR, "effect", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "pickEffect", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "viewOriented", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scaleByDistanceToView", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scale", be.READ ],
    [ be.ATTR, "color", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "localTransform", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "worldTransform", be.READ ],
    [ be.METHOD, "SetCurrentColor", be.WRAP ]
  ]
})
export class Tr2PrimitiveSet extends ITr2Renderable
{

  /**
   * Carbon Tr2PrimitiveSet.cpp:170: propagate edited color through the virtual setter.
   *
   * @param {*} names The changed members; a change to `color` calls `SetCurrentColor`.
   * @returns {boolean} Always true.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(names)
  {
    if (IsMatch(names, "color")) this.SetCurrentColor(this.color);
    return true;
  }

  /** m_localTransform (Matrix) [READWRITE, PERSIST] */
  @type.mat4
  localTransform = mat4.create();

  /** m_worldTransform (Matrix) [READ] */
  @type.mat4
  worldTransform = mat4.create();

  /**
   * m_pythonUserData (PyObject*, Tr2PrimitiveSet.h:79): the host's data. A plain field with no row: no member may
   * hold a Python object pointer.
   *
   * @type {*}
   */
  _userData = null;

  /** m_viewOriented (bool) [READWRITE, PERSIST] */
  @type.boolean
  viewOriented = false;

  /** m_scaleByDistanceToView (bool) [READWRITE, PERSIST] */
  @type.boolean
  scaleByDistanceToView = false;

  /** m_color (Color) [READWRITE, NOTIFY, PERSIST] */
  @type.color
  color = vec4.fromValues(0.5, 0.5, 0.5, 1);

  /** m_scale (float) [READ] */
  @type.float32
  scale = 1;

  /** m_effect (Tr2EffectPtr) [READWRITE, NOTIFY, PERSIST] */
  @type.object.ref("Tr2Effect")
  effect = null;

  /** m_pickEffect (Tr2EffectPtr) [READWRITE, NOTIFY, PERSIST] */
  @type.object.ref("Tr2Effect")
  pickEffect = null;

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /**
   * Carbon method SetCurrentColor (MAP_METHOD_AND_WRAP).
   *
   * @param {vec4} _color The colour; the base does nothing with it.
   * @implemented
   */
  SetCurrentColor(_color)
  {
  }

  /**
   * Native local-space bound; CleanUp in derived sets deliberately retains it.
   *
   * @carbon
   */
  @type.vec4
  boundingSphere = vec4.create();

  /**
   * Native opaque/picking dispatch (cpp:52), despite its stale transparent comment.
   *
   * @adapted the effect is asked `IsGood()` first, which renews what it
   *   holds and skips it while its resource is not good (Tr2Effect.IsGood).
   * @param {ITriRenderBatchAccumulator} accumulator The accumulator that receives the batches.
   * @param {number} batchType The `TriBatchType`; opaque draws with `effect`, picking with `pickEffect`.
   * @param {Tr2PerObjectData|null} perObjectData The per-object data the batches use.
   * @param {number} _reason The `Tr2RenderReason`; ignored.
   * @carbon
   */
  GetBatches(accumulator, batchType, perObjectData, _reason)
  {
    if (batchType === TriBatchType.TRIBATCHTYPE_OPAQUE && this.effect && this.effect.IsGood())
      this.GetBatchesImpl(accumulator, perObjectData, this.effect, Tr2PrimitiveSet.GetBatchesReason.Draw);
    else if (batchType === TriBatchType.TRIBATCHTYPE_PICKING && this.pickEffect && this.pickEffect.IsGood())
      this.GetBatchesImpl(accumulator, perObjectData, this.pickEffect, Tr2PrimitiveSet.GetBatchesReason.Picking);
  }

  /**
   * Native subclasses supply their own geometry.
   *
   * @param {ITriRenderBatchAccumulator} _accumulator The accumulator that receives the batch.
   * @param {Tr2PerObjectData|null} _perObjectData The per-object data the batch uses.
   * @param {Tr2Effect} _effect The material to draw with.
   * @param {number} _reason A `Tr2PrimitiveSet.GetBatchesReason`.
   * @abstract
   * @carbon
   */
  @meta.abstract
  GetBatchesImpl(_accumulator, _perObjectData, _effect, _reason)
  {
  }

  /**
   * Native primitive sets participate in transparent sorting (cpp:47).
   *
   * @returns {boolean} Always true.
   * @implemented
   * @carbon
   */
  HasTransparentBatches()
  {
    return true;
  }

  /**
   * Distance from the view to the bounding sphere's surface (cpp:67-75).
   *
   * @returns {number} The distance from the view position to the world-space sphere's surface.
   * @implemented
   * @carbon
   */
  GetSortValue()
  {
    const bound = this.GetBoundingSphere(Tr2PrimitiveSet.scratch.vec4_0);
    const eye = Tr2Renderer.GetViewPosition();
    const dx = eye[0] - bound[0], dy = eye[1] - bound[1], dz = eye[2] - bound[2];
    return Math.sqrt(dx * dx + dy * dy + dz * dz) - bound[3];
  }

  /**
   * An optional output replaces Carbon's value-returned world sphere (cpp:82).
   *
   * @param {vec4} out Receives the world-space sphere: centre, then radius times `scale`.
   * @returns {vec4} `out`.
   * @adapted the caller passes the output Carbon returns by value
   * @carbon
   */
  GetBoundingSphere(out) // alloc: value-returned sphere belongs to the caller.
  {
    vec3.transformMat4(out, this.boundingSphere, this.worldTransform);
    out[3] = this.boundingSphere[3] * this.scale;
    return out;
  }

  /**
   * Native transform reference (header:29).
   *
   * @returns {mat4} The live world transform.
   * @implemented
   * @carbon
   */
  GetWorldTransform()
  {
    return this.worldTransform;
  }

  /**
   * The JS object is Carbon's raw-root picking identity (header:39).
   * GetID/GetPickingBatches implement the native ITr2Pickable contract.
   *
   * @param {number} _areaId The area ID; ignored.
   * @returns {Tr2PrimitiveSet} This set.
   * @adapted JavaScript has no raw root pointer: the object itself is the picking identity
   * @carbon
   */
  GetID(_areaId)
  {
    return this;
  }

  /**
   * Both cpp-local native structs contain exactly one WorldMat (cpp:93-114).
   *
   * @param {ITriRenderBatchAccumulator} accumulator The accumulator the vertex and pixel records are leased from.
   * @returns {Tr2PerObjectDataStandard|null} The data with `WorldMat` set in both records, or null when a lease fails.
   * @adapted JavaScript has no structs to copy: the two records are leased by layout name and WorldMat is set on each.
   *   The Tr2PerObjectDataStandard is constructed directly where Carbon allocates it from the accumulator, so null is
   *   answered when a record lease fails where Carbon answers it when that allocation fails
   * @carbon
   */
  GetPerObjectData(accumulator)
  {
    // These existing layouts have the identical native single-matrix shape.
    const vs = accumulator.Alloc("EvePerObjectVSData");
    if (!vs) return null;
    const ps = accumulator.Alloc("EvePerObjectPSData");
    if (!ps) return null;
    const data = new Tr2PerObjectDataStandard();
    data.vs = vs;
    data.ps = ps;
    data.vs.SetAndTranspose("WorldMat", this.worldTransform);
    data.ps.SetAndTranspose("WorldMat", this.worldTransform);
    return data;
  }

  /**
   * Native view-facing and distance-scaled transform (cpp:109-167), from the
   * renderer's current view; matrix composition reverses Carbon order.
   *
   * @implemented
   * @carbon
   */
  UpdateTransform()
  {
    const view = Tr2Renderer.GetViewTransform(), local = this.localTransform;
    const world = this.worldTransform, { vec3_0 } = Tr2PrimitiveSet.scratch;
    this.scale = 1;
    if (this.scaleByDistanceToView)
    {
      const eye = Tr2Renderer.GetViewPosition();
      this.scale = Math.abs(((eye[0] - local[12]) * view[2] +
        (eye[1] - local[13]) * view[6] + (eye[2] - local[14]) * view[10]) *
        Tr2PrimitiveSet.primitiveDistanceScaleMultiplier * Tr2Renderer.GetFieldOfView());
    }
    if (this.viewOriented)
    {
      mat4.identity(world);
      for (let row = 0; row < 3; row++) for (let column = 0; column < 3; column++)
        world[row * 4 + column] = view[column * 4 + row];
    }
    else mat4.copy(world, local);
    vec3.set(vec3_0, this.scale, this.scale, this.scale);
    // Carbon: scale_mat * rotation/local; gl applies scale on the right.
    mat4.scale(world, world, vec3_0);
    if (this.viewOriented)
    {
      world[12] = local[12]; world[13] = local[13]; world[14] = local[14];
    }
  }

  /**
   * Native bit-mask dispatch through the regular batch gates (cpp:182).
   *
   * @param {ITriRenderBatchAccumulator} accumulator The accumulator that receives the batches.
   * @param {number} pickTypes `Tr2PickType` bits selecting the batch types.
   * @param {Tr2PerObjectData|null} perObjectData The per-object data the batches use.
   * @implemented
   * @carbon
   */
  GetPickingBatches(accumulator, pickTypes, perObjectData)
  {
    if (pickTypes & Tr2PickType.PICK_TYPE_PICKING) this.GetBatches(accumulator, TriBatchType.TRIBATCHTYPE_PICKING, perObjectData);
    if (pickTypes & Tr2PickType.PICK_TYPE_OPAQUE) this.GetBatches(accumulator, TriBatchType.TRIBATCHTYPE_OPAQUE, perObjectData);
    if (pickTypes & Tr2PickType.PICK_TYPE_TRANSPARENT)
    {
      this.GetBatches(accumulator, TriBatchType.TRIBATCHTYPE_TRANSPARENT, perObjectData);
      this.GetBatches(accumulator, TriBatchType.TRIBATCHTYPE_ADDITIVE, perObjectData);
    }
  }

  @be.setting({
    name: "primitiveDistanceScaleMultiplier",
    category: SettingCategory.SCENE_DETAIL
  })
  static primitiveDistanceScaleMultiplier = 1 / 7;

  static scratch = { vec3_0: vec3.create(), vec4_0: vec4.create() };

  /** @carbon */
  static GetBatchesReason = Object.freeze({
    Draw: 0,
    Picking: 1,
  });

}

