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
import { ITr2BoundingBox } from "../../core/ITr2BoundingBox.js";
import { IWorldPosition } from "../../core/IWorldPosition.js";
import { ITriTargetable } from "../../core/ITriTargetable.js";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../global/statistics/trinityTelemetryCategory.js";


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
   * @param {EveUpdateContext} updateContext The frame's update context; supplies the time.
   * @returns {boolean} Always true.
   */
  UpdateSyncronous(updateContext = null)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveRootTransform::UpdateSyncronous");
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
    TelemetryZone.end(zone);
    return true;
  }

  /**
   * Carbon advances inherited async content from UpdateSyncronous for this root.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} _updateContext Unused.
   */
  UpdateAsyncronous(_updateContext)
  {
  }

  /**
   * Advances this detached root in Carbon's synchronous/asynchronous order.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext The frame's update context.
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
   * @param {TriFrustum} frustum The frame's frustum.
   * @param {mat4} _parentTransform Unused; the root's own matrix is used instead.
   * @returns {mat4} What the base pass returns.
   */
  UpdateViewDependentData(frustum, _parentTransform)
  {
    return super.UpdateViewDependentData(frustum, this._lastUpdateMatrix);
  }

  /**
   * Root transforms have no damage locators.
   *
   * @implemented
   * @carbon
   * @returns {number} Always 0.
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
   * @param {number} _index Unused.
   * @param {boolean} _inWorldSpace Unused.
   * @param {vec3} out Receives the root's world translation.
   * @returns {boolean} Always true.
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
   * @param {number} _index Unused.
   * @param {boolean} _inWorldSpace Unused.
   * @param {vec3} out Receives (0, 1, 0).
   * @returns {boolean} Always true.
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
   * @param {number} locator The damage locator index.
   * @param {vec3} _posPrev Unused.
   * @param {vec3} posNow The projectile's current position.
   * @param {number} epsilon The squared distance that counts as a hit.
   * @param {vec3} out Receives the target point.
   * @returns {boolean} True when posNow is within epsilon of the target point.
   */
  GetImpactPosition(locator, _posPrev, posNow, epsilon, out)
  {
    this.GetDamageLocatorPosition(locator, true, out);
    return vec3.squaredDistance(posNow, out) < Number(epsilon);
  }

  /**
   * Root transforms never use shield impact geometry.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always false.
   */
  HasImpactConfigurationShield()
  {
    return false;
  }

  /**
   * Root transforms use their only target point.
   *
   * @implemented
   * @carbon
   * @param {vec3} _position Unused.
   * @returns {number} Always 0.
   */
  GetClosestDamageLocatorIndex(_position)
  {
    return 0;
  }

  /**
   * Root transforms use their only target point.
   *
   * @implemented
   * @carbon
   * @param {vec3} _position Unused.
   * @returns {number} Always 0.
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
   * @returns {number} The bounding-sphere radius.
   */
  GetRadius()
  {
    return this.boundingSphereRadius;
  }

  /**
   * Root transforms do not create attached impact overlays.
   *
   * @implemented
   * @carbon
   * @param {number} _damageLocatorIndex Unused.
   * @param {vec3} _direction Unused.
   * @param {number} _lifeTime Unused.
   * @param {number} _size Unused.
   * @returns {number} Always -1.
   */
  CreateImpact(_damageLocatorIndex, _direction, _lifeTime, _size)
  {
    return -1;
  }

  /**
   * Root transforms do not update attached impact overlays.
   *
   * @implemented
   * @carbon
   * @param {vec3} _out Unused.
   * @param {vec3} _direction Unused.
   * @param {number} _impactIndex Unused.
   * @returns {boolean} Always false.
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
   * @param {vec3} hit The hit position.
   * @param {vec3} source The firing position.
   * @param {vec3} out Receives the miss position.
   * @returns {vec3} out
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
   * @returns {number} The bounding-sphere radius.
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


  /**
   * Carbon's default (ITriTargetable.h:23-26): no impact configuration.
   * @returns {number}
   *
   * @implemented
   * @carbon
   * @delegates ITriTargetable#GetImpactConfiguration
   */
  GetImpactConfiguration()
  {
    return ITriTargetable.prototype.GetImpactConfiguration.call(this);
  }

  /**
   * Carbon's default (ITriTargetable.h:32-34) ignores the locator.
   * @param {number} _locator
   *
   * @implemented
   * @carbon
   * @returns {void}
   * @delegates ITriTargetable#SetLastDamageLocatorHit
   */
  SetLastDamageLocatorHit(_locator)
  {
    return ITriTargetable.prototype.SetLastDamageLocatorHit.call(this, _locator);
  }
}

// Supported native interfaces; ITriTargetable and ITr2Pickable are not declared yet.
// EveRootTransform_Blue.cpp:11-16,60 bypasses the EveTransform exposure table.
