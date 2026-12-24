import { exposure as be } from "#be";

// Source: trinity/trinity/Tr2Transform.h
// Source: trinity/trinity/Tr2Transform.cpp
// Source: trinity/trinity/Tr2Transform_Blue.cpp
import { TriBatchType } from "#consts/graphics";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { type } from "#schema";
import { vec3 } from "#math/vec3";
import { Tr2TransformModifier } from "../generated/trinityCore/enums.js";
import { ITr2Renderable } from "./ITr2Renderable.js";
import { blue, CcpTime, BlueList } from "#blue";
import { Tr2Renderer } from "./Tr2Renderer.js";
import { TriCurveSet } from "../curves/TriCurveSet.js";


// Carbon uses row vectors. A single matrix has the same flat bytes as our
// gl-matrix value, but every Carbon product reverses operands in JavaScript.
// Thus Carbon local * parent is mat4.multiply(world, parent, local), and the
// longer compatibility-modifier products below are reversed in full.

function axisLength(matrix, offset)
{
  return Math.sqrt(matrix[offset] * matrix[offset] + matrix[offset + 1] * matrix[offset + 1] + matrix[offset + 2] * matrix[offset + 2]);
}

function axisLengthSquared(matrix, offset)
{
  return matrix[offset] * matrix[offset]
    + matrix[offset + 1] * matrix[offset + 1]
    + matrix[offset + 2] * matrix[offset + 2];
}

function rotateIntoBasis(out, value, matrix)
{
  const x = value[0];
  const y = value[1];
  const z = value[2];
  out[0] = x * matrix[0] + y * matrix[1] + z * matrix[2];
  out[1] = x * matrix[4] + y * matrix[5] + z * matrix[6];
  out[2] = x * matrix[8] + y * matrix[9] + z * matrix[10];
  return out;
}

function changeBase(out, forward, up, right)
{
  vec3.cross(right, up, forward);
  mat4.identity(out);
  out[0] = right[0];
  out[1] = right[1];
  out[2] = right[2];
  out[4] = up[0];
  out[5] = up[1];
  out[6] = up[2];
  out[8] = forward[0];
  out[9] = forward[1];
  out[10] = forward[2];
  return out;
}

function setViewBasis(out, inverseView, scale)
{
  out[0] = inverseView[0] * scale[0];
  out[1] = inverseView[1] * scale[0];
  out[2] = inverseView[2] * scale[0];
  out[4] = inverseView[4] * scale[1];
  out[5] = inverseView[5] * scale[1];
  out[6] = inverseView[6] * scale[1];
  out[8] = inverseView[8] * scale[2];
  out[9] = inverseView[9] * scale[2];
  out[10] = inverseView[10] * scale[2];
  return out;
}


/** Common transform, curve, mesh, sorting, and camera-modifier behavior. */
@be.define({
  name: "Tr2Transform",
  // Tr2Transform.h:40: the C++ base list, in Carbon's order.
  inherit: [ ITr2Renderable ],
  interfaces: [ ITr2Renderable ],
  members: [
    [ be.ATTR_CHOOSER, "modifier", be.READWRITE | be.PERSIST | be.ENUM, "trinity.Tr2TransformModifier" ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sortValueMultiplier", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "useDistanceBasedScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "update", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scaling", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "translation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "localTransform", be.READ ],
    [ be.ATTR, "worldTransform", be.READ ],
    [ be.ATTR, "distanceBasedScaleArg1", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "distanceBasedScaleArg2", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "mesh", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "curveSets", be.READ | be.PERSIST ]
  ]
})
export class Tr2Transform extends ITr2Renderable
{

  /**
   * Carbon's Update( Be::Time ) (Tr2Transform.cpp:29-40): while update is
   * enabled, advances every curve set at the Blue ticks converted to seconds.
   *
   * @implemented
   * @param {number} time Blue 100ns ticks.
   * @carbon
   */
  Update__Time(time)
  {
    if (!this.update)
    {
      return;
    }

    const curveSets = this.curveSets;
    for (let i = 0; i < curveSets.length; i++)
    {
      const curveSet = curveSets[i];
      curveSet.Update(CcpTime.timeAsDouble(time));
    }
  }

  /**
   * Carbon's Update( Be::Time ). EveTransform
   * overrides this to route between its two overloads.
   *
   * @implemented
   * @param {number} time Blue 100ns ticks.
   * @returns {void} What `Update__Time` returns, which is nothing.
   * @carbon
   */
  Update(time)
  {
    return this.Update__Time(time);
  }

  /**
   * Rebuilds local/world transforms and applies Carbon's camera modifiers from
   * the renderer's current view (Tr2Transform.cpp:42-248). The frustum is
   * Carbon's parameter and, as there, unread; matrix products reverse for
   * gl-matrix semantics.
   *
   * @implemented
   * @param {TriFrustum} _frustum The update context's frustum.
   * @param {mat4} [parentTransform] The parent's world transform.
   * @returns {mat4} The world transform.
   * @carbon
   */
  UpdateViewDependentData(_frustum, parentTransform = Tr2Transform._identity)
  {
    const scratch = Tr2Transform._scratch;
    const finalScale = scratch.finalScale;
    vec3.copy(finalScale, this.scaling);

    if (this.useDistanceBasedScale)
    {
      vec3.transformMat4(scratch.position, this.translation, parentTransform);
      vec3.subtract(scratch.direction, scratch.position, Tr2Renderer.GetViewPosition());
      const distance = vec3.length(scratch.direction);
      const fovHeight = Math.sin(Tr2Renderer.GetFieldOfView() * 0.5) * distance;
      const scaler = this.distanceBasedScaleArg1 / Math.pow(fovHeight, this.distanceBasedScaleArg2);
      vec3.scale(finalScale, finalScale, scaler * fovHeight);
    }

    mat4.copy(this.lastWorldTransform, this.worldTransform);
    mat4.fromRotationTranslationScale(this.localTransform, this.rotation, this.translation, finalScale);
    mat4.multiply(this.worldTransform, parentTransform, this.localTransform);

    switch (this.modifier)
    {
      case Tr2TransformModifier.TR2TM_BILLBOARD:
      case Tr2TransformModifier.TR2TM_SIMPLE_HALO:
        this._ApplyBillboard(finalScale, parentTransform);
        break;

      case Tr2TransformModifier.TR2TM_EVE_CAMERA_ROTATION:
        this._ApplyEveCameraRotation(finalScale, parentTransform);
        break;

      case Tr2TransformModifier.TR2TM_EVE_CAMERA_ROTATION_ALIGNED:
      case Tr2TransformModifier.TR2TM_EVE_BOOSTER:
      case Tr2TransformModifier.TR2TM_EVE_SIMPLE_HALO:
        this._ApplyCompatibilityModifier(finalScale, parentTransform);
        break;

      case Tr2TransformModifier.TR2TM_LOOK_AT_CAMERA:
        this._ApplyLookAt(finalScale, parentTransform);
        break;

      case Tr2TransformModifier.TR2TM_TRANSLATE_WITH_CAMERA:
      {
        const viewPosition = Tr2Renderer.GetViewPosition();
        this.worldTransform[12] = viewPosition[0];
        this.worldTransform[13] = viewPosition[1];
        this.worldTransform[14] = viewPosition[2];
        break;
      }

      case Tr2TransformModifier.TR2TM_PRE_TRANSLATE_WITH_CAMERA:
        vec3.add(
          scratch.position,
          Tr2Renderer.GetViewPosition(),
          this.translation
        );
        mat4.fromRotationTranslationScale(this.localTransform, this.rotation, scratch.position, finalScale);
        mat4.multiply(this.worldTransform, parentTransform, this.localTransform);
        break;
    }

    return this.worldTransform;
  }

  /**
   * Copies a new authored scale into the stable schema vector.
   *
   * @param {vec3} value The new scale.
   * @implemented
   * @carbon
   */
  SetScaling(value)
  {
    vec3.copy(this.scaling, value);
  }

  /**
   * Copies a new authored rotation into the stable schema quaternion.
   *
   * @param {quat} value The new rotation.
   * @implemented
   * @carbon
   */
  SetRotation(value)
  {
    quat.copy(this.rotation, value);
  }

  /**
   * Copies a new authored translation into the stable schema vector.
   *
   * @param {vec3} value The new translation.
   * @implemented
   * @carbon
   */
  SetTranslation(value)
  {
    vec3.copy(this.translation, value);
  }

  /**
   * Carbon's default ITr2Renderable visibility contract.
   *
   * @param {EveUpdateContext} _updateContext The frame's update context; ignored.
   * @returns {boolean} Always true.
   * @implemented
   */
  IsVisible(_updateContext)
  {
    return true;
  }

  /**
   * Abstract ITr2Renderable per-object-data obligation: Carbon's pure virtual
   * `GetPerObjectData( ITriRenderBatchAccumulator* accumulator )`
   * (ITr2Renderable.h:56), left unimplemented by Tr2Transform
   * (Tr2Transform.h:68).
   *
   * @abstract
   * @param {ITriRenderBatchAccumulator} _accumulator The accumulator.
   * @returns {Tr2PerObjectData|null} The object's per-object data.
   */
  @be.abstract
  GetPerObjectData(_accumulator)
  {
  }

  /**
   * Returns whether the displayed mesh has transparent areas.
   *
   * @returns {boolean} True when displayed and the mesh has transparent areas.
   * @implemented
   * @carbon
   */
  HasTransparentBatches()
  {
    return !!(
      this.display &&
      this.mesh &&
      this.mesh.GetAreas(TriBatchType.TRIBATCHTYPE_TRANSPARENT).length
    );
  }

  /**
   * Delegates the requested area vector to the authored mesh.
   *
   * @adapted Returns whether JavaScript mesh delegation committed a batch; Carbon's void
   *   method exposes no result.
   * @param {ITriRenderBatchAccumulator} batches The accumulator that receives the batches.
   * @param {number} batchType The `TriBatchType` whose mesh areas are drawn.
   * @param {Tr2PerObjectData} perObjectData The per-object data the batches use.
   * @param {number} _reason The `Tr2RenderReason`; ignored.
   * @returns {boolean} True when the mesh committed a batch.
   * @carbon
   */
  GetBatches(batches, batchType, perObjectData, _reason)
  {
    if (this.display && this.mesh)
    {
      return this.mesh.GetBatches(
        batches,
        this.mesh.GetAreas(batchType),
        perObjectData
      ) === true;
    }
    return false;
  }

  /**
   * Returns camera distance times the authored sort multiplier (Tr2Transform.cpp:271-276).
   *
   * @returns {number} The sort value.
   * @implemented
   * @carbon
   */
  GetSortValue()
  {
    const viewPosition = Tr2Renderer.GetViewPosition();
    const dx = viewPosition[0] - this.worldTransform[12];
    const dy = viewPosition[1] - this.worldTransform[13];
    const dz = viewPosition[2] - this.worldTransform[14];
    return Math.sqrt(dx * dx + dy * dy + dz * dz) * this.sortValueMultiplier;
  }

  /**
   * Returns the authored mesh reference.
   *
   * @returns {*} The `mesh` member, or null.
   * @implemented
   * @carbon
   */
  GetMesh()
  {
    return this.mesh;
  }

  /**
   * Applies Carbon's billboard and squared-facing simple-halo basis.
   *
   * @param {vec3} finalScale The scale to apply, multiplied by the parent's axis lengths.
   * @param {mat4} parentTransform The parent's world transform.
   */
  _ApplyBillboard(finalScale, parentTransform)
  {
    const scratch = Tr2Transform._scratch;
    vec3.set(
      scratch.scale,
      finalScale[0] * axisLength(parentTransform, 0),
      finalScale[1] * axisLength(parentTransform, 4),
      finalScale[2] * axisLength(parentTransform, 8)
    );

    if (this.modifier === Tr2TransformModifier.TR2TM_SIMPLE_HALO)
    {
      const viewPosition = Tr2Renderer.GetViewPosition();
      vec3.set(
        scratch.direction,
        viewPosition[0] - this.worldTransform[12],
        viewPosition[1] - this.worldTransform[13],
        viewPosition[2] - this.worldTransform[14]
      );
      vec3.normalize(scratch.direction, scratch.direction);
      vec3.set(scratch.forward, this.worldTransform[8], this.worldTransform[9], this.worldTransform[10]);
      vec3.normalize(scratch.forward, scratch.forward);
      const facing = Math.max(0, vec3.dot(scratch.direction, scratch.forward));
      vec3.scale(scratch.scale, scratch.scale, facing * facing);
    }

    setViewBasis(this.worldTransform, Tr2Renderer.GetInverseViewTransform(), scratch.scale);
  }

  /**
   * Applies Carbon's EVE camera rotation while retaining world translation.
   *
   * @param {vec3} finalScale The scale to apply.
   * @param {mat4} parentTransform The parent's world transform; it places the translation.
   */
  _ApplyEveCameraRotation(finalScale, parentTransform)
  {
    const scratch = Tr2Transform._scratch;
    vec3.transformMat4(scratch.position, this.translation, parentTransform);
    mat4.fromRotationTranslationScale(this.localTransform, this.rotation, scratch.position, finalScale);
    vec3.set(
      scratch.translation,
      this.localTransform[12],
      this.localTransform[13],
      this.localTransform[14]
    );
    // Carbon local * inverseView -> gl-matrix inverseView * local.
    mat4.multiply(this.worldTransform, Tr2Renderer.GetInverseViewTransform(), this.localTransform);
    this.worldTransform[12] = scratch.translation[0];
    this.worldTransform[13] = scratch.translation[1];
    this.worldTransform[14] = scratch.translation[2];
  }

  /**
   * Applies the aligned, booster, and EVE simple-halo compatibility modes.
   *
   * @param {vec3} finalScale The scale to apply.
   * @param {mat4} parentTransform The parent's world transform.
   */
  _ApplyCompatibilityModifier(finalScale, parentTransform)
  {
    const scratch = Tr2Transform._scratch;
    mat4.fromTranslation(scratch.translationMatrix, this.translation);
    mat4.multiply(this.worldTransform, parentTransform, scratch.translationMatrix);

    const viewPosition = Tr2Renderer.GetViewPosition();
    vec3.set(
      scratch.direction,
      viewPosition[0] - this.worldTransform[12],
      viewPosition[1] - this.worldTransform[13],
      viewPosition[2] - this.worldTransform[14]
    );
    rotateIntoBasis(scratch.forward, scratch.direction, parentTransform);

    scratch.forward[0] /= axisLengthSquared(parentTransform, 0);
    scratch.forward[1] /= axisLengthSquared(parentTransform, 4);
    scratch.forward[2] /= axisLengthSquared(parentTransform, 8);
    const distanceCenter = vec3.length(scratch.forward);
    vec3.normalize(scratch.forward, scratch.forward);

    const view = Tr2Renderer.GetViewTransform();
    vec3.set(scratch.right, view[0], view[4], view[8]);
    rotateIntoBasis(scratch.right, scratch.right, parentTransform);
    vec3.cross(scratch.up, scratch.forward, scratch.right);
    vec3.normalize(scratch.up, scratch.up);
    changeBase(scratch.align, scratch.forward, scratch.up, scratch.baseRight);

    // Carbon Rotation(rotation) * align -> gl-matrix align * rotation.
    mat4.fromQuat(scratch.rotationMatrix, this.rotation);
    mat4.multiply(scratch.align, scratch.align, scratch.rotationMatrix);

    if (this.modifier === Tr2TransformModifier.TR2TM_EVE_SIMPLE_HALO)
    {
      vec3.set(scratch.axis, this.worldTransform[8], this.worldTransform[9], this.worldTransform[10]);
      vec3.normalize(scratch.axis, scratch.axis);
      vec3.negate(scratch.axis, scratch.axis);
      vec3.normalize(scratch.normalizedDirection, scratch.direction);
      const facing = Math.max(0, vec3.dot(scratch.normalizedDirection, scratch.axis));
      vec3.scale(scratch.scale, this.scaling, facing);
      mat4.fromScaling(scratch.scaleMatrix, scratch.scale);
      // Carbon scale * align * world -> gl-matrix world * align * scale.
      mat4.multiply(this.worldTransform, this.worldTransform, scratch.align);
      mat4.multiply(this.worldTransform, this.worldTransform, scratch.scaleMatrix);
    }
    else if (this.modifier === Tr2TransformModifier.TR2TM_EVE_BOOSTER)
    {
      const radius = 0.5;
      const b = Math.sqrt(distanceCenter * distanceCenter - radius * radius);
      let scale = b / distanceCenter;
      const translation = -radius * radius / (distanceCenter * scale);
      scale *= this.scaling[0];
      vec3.set(scratch.scale, scale, scale, scale);
      mat4.fromScaling(scratch.scaleMatrix, scratch.scale);
      vec3.set(scratch.position, 0, 0, translation);
      mat4.fromTranslation(scratch.translationMatrix, scratch.position);
      // Carbon translation * align * scale * world -> world * scale * align * translation.
      mat4.multiply(this.worldTransform, this.worldTransform, scratch.scaleMatrix);
      mat4.multiply(this.worldTransform, this.worldTransform, scratch.align);
      mat4.multiply(this.worldTransform, this.worldTransform, scratch.translationMatrix);
    }
    else
    {
      mat4.fromScaling(scratch.scaleMatrix, finalScale);
      // Carbon align * world then scale * world -> world * align * scale.
      mat4.multiply(this.worldTransform, this.worldTransform, scratch.align);
      mat4.multiply(this.worldTransform, this.worldTransform, scratch.scaleMatrix);
    }
  }

  /**
   * Applies Carbon's look-at-camera basis, including its degenerate zero axes.
   *
   * @param {vec3} finalScale The scale to apply, multiplied by the parent's axis lengths.
   * @param {mat4} parentTransform The parent's world transform.
   */
  _ApplyLookAt(finalScale, parentTransform)
  {
    const scratch = Tr2Transform._scratch;
    vec3.set(
      scratch.position,
      this.worldTransform[12],
      this.worldTransform[13],
      this.worldTransform[14]
    );
    mat4.lookAtCarbon(scratch.lookAt, Tr2Renderer.GetViewPosition(), scratch.position, Tr2Transform._worldUp);
    mat4.transpose(scratch.lookAt, scratch.lookAt);
    vec3.set(
      scratch.scale,
      finalScale[0] * axisLength(parentTransform, 0),
      finalScale[1] * axisLength(parentTransform, 4),
      finalScale[2] * axisLength(parentTransform, 8)
    );
    setViewBasis(this.worldTransform, scratch.lookAt, scratch.scale);
  }

  /**
   * m_modifier (Tr2TransformModifier - enum Tr2TransformModifier) [READWRITE, PERSIST, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Tr2Transform_Blue.cpp:49); chooser ModifierChooser (trinity/trinity/Tr2Transform_Blue.cpp:8).
   */
  @type.int32
  @type.enum("trinity.Tr2TransformModifier")
  modifier = Tr2TransformModifier.TR2TM_NONE;

  /** m_localTransform (Matrix) [READ] */
  @type.mat4
  localTransform = mat4.create();

  /** m_worldTransform (Matrix) [READ] */
  @type.mat4
  worldTransform = mat4.create();

  /**
   * Protected Carbon motion-history state; not part of the Blue schema.
   *
   * @carbon
   */
  lastWorldTransform = mat4.create();

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_scaling (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  scaling = vec3.fromValues(1, 1, 1);

  /** m_rotation (Quaternion) [READWRITE, PERSIST] */
  @type.quat
  rotation = quat.create();

  /** m_translation (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  translation = vec3.create();

  /** m_distanceBasedScaleArg1 (float) [READWRITE, PERSIST] */
  @type.float32
  distanceBasedScaleArg1 = 0.2;

  /** m_distanceBasedScaleArg2 (float) [READWRITE, PERSIST] */
  @type.float32
  distanceBasedScaleArg2 = 0.63;

  /** m_mesh (Tr2MeshBasePtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2MeshBase")
  mesh = null;

  /** m_curveSets (PTriCurveSetVector) [READ, PERSIST] */
  @type.list("TriCurveSet")
  curveSets = new BlueList();

  /** m_useDistanceBasedScale (bool) [READWRITE, PERSIST] */
  @type.boolean
  useDistanceBasedScale = false;

  /** m_display (bool) [READWRITE, PERSIST] */
  @type.boolean
  display = true;

  /** m_update (bool) [READWRITE, PERSIST] */
  @type.boolean
  update = true;

  /** m_sortValueMultiplier (float) [READWRITE, PERSIST] */
  @type.float32
  sortValueMultiplier = 1;

  static Tr2TransformModifier = Tr2TransformModifier;

  static _identity = mat4.create();
  static _worldUp = Object.freeze([0, 1, 0]);
  static _scratch = {
    align: mat4.create(),
    lookAt: mat4.create(),
    rotationMatrix: mat4.create(),
    scaleMatrix: mat4.create(),
    translationMatrix: mat4.create(),
    axis: vec3.create(),
    baseRight: vec3.create(),
    direction: vec3.create(),
    finalScale: vec3.create(),
    forward: vec3.create(),
    normalizedDirection: vec3.create(),
    position: vec3.create(),
    right: vec3.create(),
    scale: vec3.create(),
    translation: vec3.create(),
    up: vec3.create()
  };

}

// Carbon gives this a chooser (trinity/trinity/Tr2Transform_Blue.cpp:8) but never registers it,
// so it takes no exposure.
