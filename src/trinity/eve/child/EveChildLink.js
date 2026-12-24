import { BeClasses } from "#exposure/registry";
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildLink.h
import { exposure as be } from "#be";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { EveSpaceObject2 } from "../spaceObject/EveSpaceObject2.js";
import { EveChildMesh } from "./EveChildMesh.js";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { sph3 } from "#math/sph3";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { BlueList } from "#blue";
import { ITr2ValueBinding } from "../../curves/ITr2ValueBinding.js";
import { ITriFunction } from "../../../blue/interfaces/ITriFunction.js";

/**
 * A stretched link between a shield hull and an arc target: it orients itself
 * along the arc, keeps its own final world placement, and inherits the hull per-object values.
 */
@be.define({
  notOwned: [
    "target"
  ],
  name: "EveChildLink",
  // EveChildLink.h:15-16: the C++ base list, in Carbon's order.
  inherit: [ EveChildMesh ],
  // EveChildLink_Blue.cpp:10-23, in Carbon's order.
  interfaces: [ EveChildMesh ],
  members: [
    [ be.ATTR, "currentDirection", be.READ ],
    [ be.ATTR, "currentDistance", be.READ ],
    [ be.ATTR, "target", be.READWRITE ],
    [ be.ATTR, "linkStrength", be.READ ],
    [ be.ATTR, "linkBarrier", be.READWRITE ],
    [ be.ATTR, "targetRadius", be.READWRITE ],
    [ be.ATTR, "linkStrengthCurves", be.READ | be.PERSIST ],
    [ be.ATTR, "linkStrengthBindings", be.READ | be.PERSIST ]
  ],
  chainTo: EveChildMesh
})
export class EveChildLink extends EveChildMesh
{

  /** m_linkStrengthCurves (PITriFunctionVector) [READ, PERSIST] */
  @type.list("ITriFunction")
  linkStrengthCurves = new BlueList();

  /** m_linkStrengthBindings (PITr2ValueBindingVector) [READ, PERSIST] */
  @type.list("ITr2ValueBinding")
  linkStrengthBindings = new BlueList();

  /** m_linkBarrier (float) [READWRITE] */
  @type.float32
  linkBarrier = 1;

  /** m_currentDistance (float) [READ] */
  @type.float32
  currentDistance = 0;

  /** m_currentDirection (Vector3) [READ] */
  @type.vec3
  currentDirection = vec3.fromValues(0, 0, 1);

  /** m_target (ITriVectorFunctionPtr) [READWRITE] */
  @type.object.ref("ITriVectorFunction")
  target = null;

  /** m_linkStrength (float) [READ] */
  @type.float32
  linkStrength = 0;

  /** m_targetRadius (float) [READWRITE] */
  @type.float32
  targetRadius = 0.5;


  /**
   * Resolves the link direction and distance from the parent's model center to
   * the target function (EveChildLink.cpp:40-68).
   *
   * @param {object} updateContext Scene-wide EveUpdateContext; supplies the time the target is sampled at.
   * @param {object} params EveChildUpdateParams; supplies the space-object parent the link starts from.
   * @adapted Omits the base EveChildMesh::UpdateSyncronous call; only link
   *   targeting runs here.
   * @carbon
   */
  UpdateSyncronous(updateContext, params)
  {
    // Carbon first calls EveChildMesh::UpdateSyncronous (EveChildLink.cpp:42);
    // this override currently omits that call.
    if (!this.target)
    {
      return;
    }
    const targetPosition = EveChildLink._targetPosition;
    vec3.set(targetPosition, 0, 0, 0);
    this.target.GetValueAt__Ticks(updateContext.GetTime(), targetPosition);
    if (!params.spaceObjectParent)
    {
      // EveChildLink.cpp:57-60: without a source parent there is no direction.
      return;
    }
    const sourcePosition = EveChildLink._sourcePosition;
    vec3.set(sourcePosition, 0, 0, 0);
    params.spaceObjectParent.GetModelCenterWorldPosition(sourcePosition);
    vec3.subtract(this.currentDirection, targetPosition, sourcePosition);
    this.currentDistance = vec3.length(this.currentDirection);
    vec3.normalize(this.currentDirection, this.currentDirection);
  }

  /**
   * Evaluates the link-strength curves/bindings, then composes the link
   * placement matrices and the per-object VS record
   * (EveChildLink.cpp:74-152). Replaces (does not call) the EveChildMesh
   * async update, as Carbon does.
   *
   * @param {object} _updateContext Scene-wide EveUpdateContext; unused.
   * @param {object} params EveChildUpdateParams; supplies the parent world transform.
   * @adapted Per-object GPU buffer invalidation (cpp:143-144) is not ported
   *   yet; the vs/ps records are the backend-neutral value classes.
   * @carbon
   */
  UpdateAsyncronous(_updateContext, params)
  {
    // Update the special link curves with last frame's strength, then copy
    // the bound values (EveChildLink.cpp:76-85).
    const linkStrengthCurves = this.linkStrengthCurves;
    for (let i = 0; i < linkStrengthCurves.length; i++)
    {
      const curve = linkStrengthCurves[i];
      curve.UpdateValue(this.linkStrength);
    }
    const linkStrengthBindings = this.linkStrengthBindings;
    for (let i = 0; i < linkStrengthBindings.length; i++)
    {
      const binding = linkStrengthBindings[i];
      binding.CopyValue();
    }

    // Parent world matrix and the parent's shield ellipsoid offset
    // (EveChildLink.cpp:87-106).
    const shieldEllipsoidCenter = EveChildLink._shieldEllipsoidCenter;
    vec3.set(shieldEllipsoidCenter, 0, 0, 0);
    if (params.childParent)
    {
      params.childParent.GetLocalToWorldTransform(this.worldTransform);
    }
    else if (params.spaceObjectParent)
    {
      params.spaceObjectParent.GetLocalToWorldTransform(this.worldTransform);
      // Carbon queries the EveSpaceObject2 interface for GetShapeEllipsoid
      // (EveChildLink.cpp:96-101); other parents keep the zero center.
      const spaceObject = BeClasses.DynamicCast(params.spaceObjectParent, EveSpaceObject2);
      if (spaceObject) spaceObject.GetShapeEllipsoid(shieldEllipsoidCenter, EveChildLink._shieldEllipsoidRadii);
    }
    else
    {
      return;
    }

    // Link rotation arcs the authored +Y mesh axis onto the current direction
    // (EveChildLink.cpp:108-111, TriMatrixRotationArc).
    const linkRotation = EveChildLink._linkRotation;
    quat.rotationTo(EveChildLink._arcQuat, EveChildLink._meshDirection, this.currentDirection);
    mat4.fromQuat(linkRotation, EveChildLink._arcQuat);

    if (this.currentDistance <= this.targetRadius)
    {
      // Always at 100% within the target radius (EveChildLink.cpp:113-117).
      this.linkStrength = 1;
    }
    else
    {
      // Strength from distance vs. barrier (EveChildLink.cpp:119-123).
      const div = Math.abs(this.linkBarrier - this.targetRadius);
      this.linkStrength = Math.min(1, Math.max(0, 1 - (this.currentDistance - this.targetRadius) / div));
    }

    // Inverse rotation-only world matrix (EveChildLink.cpp:125-128).
    const inverseRotationWorld = EveChildLink._inverseRotationWorld;
    mat4.copy(inverseRotationWorld, this.worldTransform);
    inverseRotationWorld[12] = 0;
    inverseRotationWorld[13] = 0;
    inverseRotationWorld[14] = 0;
    mat4.inverseCarbon(inverseRotationWorld, inverseRotationWorld);

    // Carbon (row-vector): linkRotationMat * invRotationWorldMat - linkRotationMat first. (EveChildLink.cpp:131)
    mat4.multiply(linkRotation, inverseRotationWorld, linkRotation);

    // Stamp the offset to the target into the translation row
    // (EveChildLink.cpp:133-135, TriMatrixOverwriteTranslation).
    linkRotation[12] = this.currentDistance * this.currentDirection[0];
    linkRotation[13] = this.currentDistance * this.currentDirection[1];
    linkRotation[14] = this.currentDistance * this.currentDirection[2];

    // Carbon (row-vector): TranslationMatrix(shieldEllipsoidCenter) * m_worldTransform - translate first. (EveChildLink.cpp:138-140)
    const finalWorld = EveChildLink._finalWorld;
    mat4.translate(finalWorld, this.worldTransform, shieldEllipsoidCenter);

    // Carbon cpp:143-151: invalidate, inherit the hull's structs, then stamp
    // the link's own placement into the records EveChildMesh owns - Carbon
    // inherits the same pair. worldTransformLast deliberately carries the LINK
    // ROTATION rather than the previous transform, so a stretched link resolves
    // its motion vector along the arc.
    const records = this.GetPerObjectRecords();
    records.vs.Invalidate();
    records.ps.Invalidate();
    if (params.spaceObjectParent) params.spaceObjectParent.GetPerObjectStructs(records.vs, records.ps);
    records.vs.SetAndTranspose("worldTransform", finalWorld);
    records.vs.SetAndTranspose("worldTransformLast", linkRotation);
  }

  /**
   * HOTFIX visibility from Carbon: never LOD out the tethering effect - a
   * present mesh is always visible (EveChildLink.cpp:154-169).
   *
   * @param {object} _updateContext Scene-wide EveUpdateContext; unused.
   * @param {mat4} _parentTransform Parent-to-world transform; unused.
   * @param {number} _parentLod LOD of the owner space object; unused.
   * @implemented
   * @carbon
   */
  UpdateVisibility(_updateContext, _parentTransform, _parentLod)
  {
    if (!this.display)
    {
      return;
    }
    this._isVisible = false;
    this.currentScreenSize = -1;
    if (this.mesh)
    {
      this._isVisible = true;
    }
  }

  /**
   * Sphere at the center of the link: (direction, 1) * distance / 2
   * transformed by the world matrix (EveChildLink.cpp:171-178).
   *
   * @param {vec4} out Receives the world centre in xyz and radius in w.
   * @param {number} [_query] The bounding-sphere query type; unused.
   * @returns {boolean} Always true.
   * @implemented
   * @carbon
   */
  GetBoundingSphere(out, _query = 0)
  {
    const halfDistance = this.currentDistance / 2;
    vec4.set(
      out,
      this.currentDirection[0] * halfDistance,
      this.currentDirection[1] * halfDistance,
      this.currentDirection[2] * halfDistance,
      halfDistance
    );
    sph3.transformMat4(out, out, this.worldTransform);
    return true;
  }

  /**
   * Links never cast shadows (EveChildLink.cpp:180-183).
   *
   * @param {object} _cameraFrustum The camera frustum; unused.
   * @param {object} _shadowFrustum The shadow frustum; unused.
   * @param {number} _renderReason The Tr2RenderReason; unused.
   * @param {Array<number>|null} _sizeInShadow Receives the size in shadow; not written.
   * @returns {boolean} Always false.
   * @implemented
   * @carbon
   */
  IsCastingShadow__ShadowFrustum(_cameraFrustum, _shadowFrustum, _renderReason, _sizeInShadow)
  {
    return false;
  }

  /**
   * Carbon GetLocalToWorldTransform( Matrix& ) (EveChildLink.cpp:189-192): copies the world transform into out, and returns out.
   *
   * @implemented
   * @param {mat4} out - receives the transform
   * @returns {mat4} out
   * @carbon
   */
  GetLocalToWorldTransform(out)
  {
    return mat4.copy(out, this.worldTransform);
  }

  static _meshDirection = vec3.fromValues(0, 1, 0);

  static _arcQuat = quat.create();

  static _linkRotation = mat4.create();

  static _inverseRotationWorld = mat4.create();

  static _finalWorld = mat4.create();

  static _shieldEllipsoidCenter = vec3.create();

  static _shieldEllipsoidRadii = vec3.create();

  static _targetPosition = vec3.create();

  static _sourcePosition = vec3.create();

}
