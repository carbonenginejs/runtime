import { exposure as be } from "#be";
import { ITr2Pickable } from "../../core/ITr2Pickable.js";
// Source: trinity/trinity/Eve/EveRootTransform.h
// Source: trinity/trinity/Eve/EveRootTransform.cpp
// Source: trinity/trinity/Eve/EveRootTransform_Blue.cpp
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { type } from "#schema";
import { EveTransform } from "./EveTransform.js";
import { Tr2Transform } from "../../core/Tr2Transform.js";
import { IEveSpaceObject2 } from "../IEveSpaceObject2.js";
import { ITr2BoundingBox } from "#interfaces";
import { IWorldPosition } from "../../core/IWorldPosition.js";
import { ITriTargetable } from "../../core/ITriTargetable.js";


/**
 * A detached transform root whose own ball and model curves drive its matrix and
 * which stands in as a single targetable point for missiles and impacts.
 */
@be.define({
  name: "EveRootTransform",
  // EveRootTransform.h:16-17: the C++ base list, in Carbon's order.
  inherit: [ EveTransform, ITriTargetable ],
  // EveRootTransform_Blue.cpp:10-60, in Carbon's order.
  interfaces: [ IEveSpaceObject2, ITriTargetable, ITr2Pickable, IWorldPosition, ITr2BoundingBox ],
  members: [
    [ be.ATTR, "translationCurve", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotationCurve", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "modelRotationCurve", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "modelTranslationCurve", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "children", be.READ | be.PERSIST ],
    [ be.ATTR, "boundingSphereRadius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "observers", be.READ | be.PERSIST ],
    [ be.ATTR, "lodLevel", be.READ ],
    [ be.METHOD, "GetBoundingSphereRadius", be.WRAP ]
  ],
  chainTo: Tr2Transform
})
export class EveRootTransform extends EveTransform
{

  /** m_boundingSphereRadius (float) [READWRITE, PERSIST] */

  @type.float32
  boundingSphereRadius = -1;

  /** m_ballRotation (ITriQuaternionFunctionPtr) [READWRITE, PERSIST] */

  @type.object.ref("ITriQuaternionFunction")
  rotationCurve = null;

  /** m_modelTranslation (ITriVectorFunctionPtr) [READWRITE, PERSIST] */

  @type.object.ref("ITriVectorFunction")
  modelTranslationCurve = null;

  /** m_modelRotation (ITriQuaternionFunctionPtr) [READWRITE, PERSIST] */

  @type.object.ref("ITriQuaternionFunction")
  modelRotationCurve = null;

  /** m_ballPosition (ITriVectorFunctionPtr) [READWRITE, PERSIST] */

  @type.object.ref("ITriVectorFunction")
  translationCurve = null;

  /** @carbon */
  _lastUpdateMatrix = mat4.create();

  /**
   * Evaluates the detached ball/model curves, then advances inherited content.
   *
   * @adapted Curve outputs use CarbonEngineJS's time-first, output-second convention.
   * @carbon
   */

  UpdateSyncronous(updateContext = null)
  {
    const time = updateContext.GetTime();
    if (this.translationCurve) this.translationCurve.Update__Ticks(time, EveRootTransform._translation);
    else vec3.copy(EveRootTransform._translation, EveRootTransform._zero);
    if (this.rotationCurve) this.rotationCurve.Update__Ticks(time, EveRootTransform._rotation);
    else quat.copy(EveRootTransform._rotation, EveRootTransform._identityRotation);
    if (this.modelRotationCurve)
    {
      this.modelRotationCurve.Update__Ticks(time, EveRootTransform._modelRotation);
      // Carbon (row-vector): rotation = modelRotation * rotation - model first.
      quat.multiply(EveRootTransform._rotation, EveRootTransform._rotation, EveRootTransform._modelRotation);
    }

    mat4.fromRotationTranslation(this._lastUpdateMatrix, EveRootTransform._rotation, EveRootTransform._translation);
    if (this.modelTranslationCurve)
    {
      this.modelTranslationCurve.Update__Ticks(time, EveRootTransform._modelTranslation);
      vec3.transformMat4(EveRootTransform._modelTranslation, EveRootTransform._modelTranslation, this._lastUpdateMatrix);
      this._lastUpdateMatrix[12] = EveRootTransform._modelTranslation[0];
      this._lastUpdateMatrix[13] = EveRootTransform._modelTranslation[1];
      this._lastUpdateMatrix[14] = EveRootTransform._modelTranslation[2];
    }

    super.UpdateSyncronous(updateContext);
    super.UpdateAsyncronous(updateContext);
    return true;
  }

  /**
   * Carbon advances inherited async content from UpdateSyncronous for this root.
   *
   * @adapted
   * @carbon
   */

  UpdateAsyncronous(_updateContext)
  {
  }

  /**
   * Advances this detached root in Carbon's synchronous/asynchronous order.
   *
   * @implemented
   * @carbon
   */

  Update__UpdateContext(updateContext)
  {
    this.UpdateSyncronous(updateContext);
    this.UpdateAsyncronous(updateContext);
  }

  /**
   * Applies the detached root matrix as the inherited transform parent (EveRootTransform.cpp:70-74).
   *
   * @implemented
   * @carbon
   */

  UpdateViewDependentData(frustum, _parentTransform)
  {
    return super.UpdateViewDependentData(frustum, this._lastUpdateMatrix);
  }

  /**
   * Root transforms have no damage locators.
   *
   * @adapted
   * @carbon
   */

  GetDamageLocatorCount()
  {
    return 0;
  }

  /**
   * Returns the current root translation as the sole target point.
   *
   * @adapted CarbonEngineJS uses output parameters last and returns the targetable validity
   *   flag.
   * @carbon
   */

  GetDamageLocatorPosition(_index, _inWorldSpace, out)
  {
    vec3.set(out, this.worldTransform[12], this.worldTransform[13], this.worldTransform[14]);
    return true;
  }

  /**
   * Returns Carbon's constant +Y target direction.
   *
   * @adapted CarbonEngineJS uses output parameters last and returns the targetable validity
   *   flag.
   * @carbon
   */

  GetDamageLocatorDirection(_index, _inWorldSpace, out)
  {
    vec3.set(out, 0, 1, 0);
    return true;
  }

  /**
   * Tests whether a projectile has reached the root target point.
   *
   * @adapted CarbonEngineJS uses an out-last signature for output parameters.
   * @carbon
   */

  GetImpactPosition(locator, _posPrev, posNow, epsilon, out)
  {
    this.GetDamageLocatorPosition(locator, true, out);
    return vec3.squaredDistance(posNow, out) < Number(epsilon);
  }

  /**
   * Root transforms never use shield impact geometry.
   *
   * @adapted
   * @carbon
   */

  HasImpactConfigurationShield()
  {
    return false;
  }

  /**
   * Root transforms use their only target point.
   *
   * @adapted
   * @carbon
   */

  GetClosestDamageLocatorIndex(_position)
  {
    return 0;
  }

  /**
   * Root transforms use their only target point.
   *
   * @adapted
   * @carbon
   */

  GetGoodDamageLocatorIndex(_position)
  {
    return 0;
  }

  /**
   * Returns the authored target radius.
   *
   * @implemented
   * @carbon
   */

  GetRadius()
  {
    return this.boundingSphereRadius;
  }

  /**
   * Root transforms do not create attached impact overlays.
   *
   * @adapted
   * @carbon
   */

  CreateImpact(_damageLocatorIndex, _direction, _lifeTime, _size)
  {
    return -1;
  }

  /**
   * Root transforms do not update attached impact overlays.
   *
   * @adapted
   * @carbon
   */

  UpdateImpact(_out, _direction, _impactIndex)
  {
    return false;
  }

  /**
   * Computes a miss point just outside the root's spherical silhouette.
   *
   * @implemented
   * @carbon
   */

  GetMissPosition(hit, source, out)
  {
    this.GetDamageLocatorPosition(-1, true, out);
    if (!hit || !source) return out;
    vec3.subtract(EveRootTransform._missOffset, hit, out);
    vec3.subtract(EveRootTransform._missDirection, hit, source);
    const directionLength = vec3.length(EveRootTransform._missDirection);
    if (directionLength) vec3.scale(EveRootTransform._missDirection, EveRootTransform._missDirection, 1 / directionLength);
    vec3.scaleAndAdd(
      EveRootTransform._missOffset,
      EveRootTransform._missOffset,
      EveRootTransform._missDirection,
      -vec3.dot(EveRootTransform._missDirection, EveRootTransform._missOffset)
    );
    const offsetLength = vec3.length(EveRootTransform._missOffset);
    if (offsetLength) vec3.scale(EveRootTransform._missOffset, EveRootTransform._missOffset, 1 / offsetLength);
    return vec3.scaleAndAdd(out, out, EveRootTransform._missOffset, this.boundingSphereRadius * 1.125);
  }

  /**
   * Returns the authored bounding-sphere radius.
   *
   * @implemented
   */
  GetBoundingSphereRadius()
  {
    return this.boundingSphereRadius;
  }

  static _zero = vec3.create();
  static _translation = vec3.create();
  /** @carbon */
  static _modelTranslation = vec3.create();
  static _missOffset = vec3.create();
  static _missDirection = vec3.create();
  static _identityRotation = quat.create();
  static _rotation = quat.create();
  /** @carbon */
  static _modelRotation = quat.create();

}

// Supported native interfaces; ITriTargetable and ITr2Pickable are not declared yet.
// EveRootTransform_Blue.cpp:11-16,60 bypasses the EveTransform exposure table.
