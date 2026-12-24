// Source: trinity/trinity/Eve/SpaceObject/EveMissile.h
// Source: trinity/trinity/Eve/SpaceObject/EveMissile.cpp
import { exposure as be } from "#be";
import { Tr2DebugObjectReference } from "../../../blue/interfaces/Tr2DebugObjectReference.js";
import { Tr2DebugColor } from "../../../blue/interfaces/Tr2DebugColor.js";
import { ITr2DebugRenderer2 } from "../../../blue/interfaces/ITr2DebugRenderer2.js";

import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { sph3 } from "#math/sph3";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { type } from "#schema";
import { BlueScriptCallback } from "#exposure/BlueScriptCallback";
import { IEveSpaceObject2 } from "../IEveSpaceObject2.js";
import { ITr2Renderable } from "../../core/ITr2Renderable.js";
import { EveLODHelper } from "../EveLODHelper.js";
import { EveSpaceObject2 } from "./EveSpaceObject2.js";
import { EveMissileWarhead } from "./EveMissileWarhead.js";
import { BlueList } from "#blue";


/**
 * A missile in flight: the curve-driven ball path plus the warheads that ride
 * it, own the targeting state and supply the missile bounds.
 */
@be.define({
  notOwned: [
    "target"
  ],
  name: "EveMissile",
  // EveMissile.h:24: the C++ base list, in Carbon's order.
  inherit: [ EveSpaceObject2 ],
  // EveMissile_Blue.cpp:10-38, in Carbon's order.
  interfaces: [ IEveSpaceObject2, ITr2Renderable ],
  members: [
    [ be.ATTR, "warheads", be.READ | be.PERSIST ],
    [ be.ATTR, "updateWarheads", be.READWRITE ],
    [ be.ATTR, "target", be.READWRITE ],
    [ be.ATTR, "targetRadius", be.READWRITE ],
    [ be.ATTR, "explosionCallback", be.READWRITE ],
    [ be.METHOD, "Start", be.WRAP ],
    [ be.METHOD, "RebuildMissileBoundingSphere", be.WRAP ]
  ],
  chainTo: EveSpaceObject2
})
export class EveMissile extends EveSpaceObject2
{
  /** m_warheads (PEveMissileWarheadVector) [READ, PERSIST] */
  @type.list("EveMissileWarhead") warheads = new BlueList();
  /** m_updateWarheads (bool) [READWRITE] */
  @type.boolean updateWarheads = true;
  /** m_target (ITriTargetablePtr) [READWRITE] */
  @type.object.ref("ITriTargetable") target = null;
  /** m_targetRadius (float) [READWRITE] */
  @type.float32 targetRadius = 0;
  /** m_callback (BlueScriptCallback) [READWRITE] */
  @type.scriptCallback explosionCallback = null;

  /** @carbon */
  _inheritedStartVelocity = vec3.create();
  /** @carbon */
  _inheritedVelocity = vec3.create();
  /** @carbon */
  _time = 0;
  /** @carbon */
  _estimatedTotalAliveTime = 1;
  /** @carbon */
  _lastValidSpeed = 0;

  /**
   * Registers each warhead's sprites; Carbon does not register the missile base.
   *
   * @implemented
   * @carbon
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer.
   */
  RegisterWithQuadRenderer(quadRenderer)
  {
    for (let i = 0; i < this.warheads.length; i++)
    {
      const warhead = this.warheads[i];
      warhead.RegisterWithQuadRenderer(quadRenderer);
    }
  }

  /**
   * Forwards quad submission to each warhead with the caller's frustum and renderer.
   *
   * @implemented
   * @carbon
   * @param {TriFrustum} frustum The frame's frustum.
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer.
   */
  AddQuadsToQuadRenderer(frustum, quadRenderer)
  {
    for (let i = 0; i < this.warheads.length; i++)
    {
      const warhead = this.warheads[i];
      warhead.AddQuadsToQuadRenderer(frustum, quadRenderer);
    }
  }

  /**
   * Runs the base initialization and silences all warhead particle emitting
   * until launch.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always true.
   */
  Initialize()
  {
    super.Initialize();
    for (let i = 0; i < this.warheads.length; i++)
    {
      const warhead = this.warheads[i];
      warhead.EnableParticleEmitting(false);
    }
    return true;
  }

  /**
   * Arms the missile for a new flight: latches the launching ship's velocity and
   * the estimated flying time, resets the flight clock, and silences warhead
   * emitting.
   *
   * @implemented
   * @param {vec3} shipVelocity The launching ship's velocity, copied.
   * @param {number} estimatedFlyingTime The estimated flight time in seconds; 0 when not a number.
   */
  Start(shipVelocity, estimatedFlyingTime)
  {
    vec3.copy(this._inheritedVelocity, shipVelocity);
    this._estimatedTotalAliveTime = Number(estimatedFlyingTime) || 0;
    for (let i = 0; i < this.warheads.length; i++)
    {
      const warhead = this.warheads[i];
      warhead.EnableParticleEmitting(false);
    }
    this._time = 0;
    vec3.copy(this._inheritedStartVelocity, this._inheritedVelocity);
    this._lastValidSpeed = 0;
  }

  /**
   * Samples the flight path and its derivative to keep the estimated
   * time-to-target current, then for each live warhead advances the state
   * machine, hands it the target locator offset in missile space, integrates its
   * flight and fires the explosion callback on detonation, and finally rebuilds
   * the missile bounding sphere from the warheads.
   *
   * @adapted Target and curve output parameters are out-last; the optional script callback uses the existing JavaScript callback adapter at invocation.
   * @carbon
   * @param {EveUpdateContext} context The frame's update context; supplies the time, delta time and origin shift.
   * @returns {boolean} Always true.
   */
  UpdateSyncronous(context)
  {
    super.UpdateSyncronous(context);
    const time = context.GetTime();
    const deltaTime = context.GetDeltaT();
    mat4.identity(EveMissile._inverseBallRotation);
    if (this.rotationCurve)
    {
      quat.identity(EveMissile._ballRotation);
      this.rotationCurve.Update__Ticks(time, EveMissile._ballRotation);
      quat.invert(EveMissile._ballRotation, EveMissile._ballRotation);
      mat4.fromQuat(EveMissile._inverseBallRotation, EveMissile._ballRotation);
    }
    this._time += deltaTime;
    vec3.set(EveMissile._missilePosition, 0, 0, 0);
    vec3.set(EveMissile._missileVelocity, 0, 0, 0);
    if (this.translationCurve && this.target)
    {
      this.translationCurve.GetValueAt__Ticks(time, EveMissile._missilePosition);
      this.translationCurve.GetValueDotAt__Ticks(time, EveMissile._missileVelocity);
      this.target.GetDamageLocatorPosition(-1, true, EveMissile._targetPosition);
      const speed = vec3.length(EveMissile._missileVelocity);
      if (speed > 0)
      {
        this._estimatedTotalAliveTime = this._time + (vec3.distance(EveMissile._missilePosition, EveMissile._targetPosition) - this.targetRadius) / speed;
        this._lastValidSpeed = speed;
      }
      else if (this._lastValidSpeed > 0)
      {
        vec3.subtract(EveMissile._missileVelocity, EveMissile._missilePosition, EveMissile._targetPosition);
        const length = vec3.length(EveMissile._missileVelocity);
        if (length) vec3.scale(EveMissile._missileVelocity, EveMissile._missileVelocity, this._lastValidSpeed / length);
      }
    }

    this.GetWorldPosition(EveMissile._worldPosition);
    const originShift = context.GetOriginShift();
    for (let i = 0; i < this.warheads.length; i++)
    {
      const warhead = this.warheads[i];
      const event = warhead.UpdateState(deltaTime, this._estimatedTotalAliveTime, this.target);
      if (warhead.GetState() !== EveMissileWarhead.State.STATE_DEAD)
      {
        vec3.copy(EveMissile._locatorPosition, EveMissile._worldPosition);
        if (this.target) this.target.GetDamageLocatorPosition(warhead.GetTargetLocator(), true, EveMissile._locatorPosition);
        vec3.subtract(EveMissile._locatorOffset, EveMissile._locatorPosition, EveMissile._worldPosition);
        vec3.transformMat4(EveMissile._locatorOffset, EveMissile._locatorOffset, EveMissile._inverseBallRotation);
        mat4.fromTranslation(EveMissile._locatorTransform, EveMissile._locatorOffset);
        warhead.UpdateEndTransform(EveMissile._locatorTransform, event === EveMissileWarhead.StateChangeEvent.EVT_SWITCH_TARGET);
        if (this.updateWarheads)
        {
          warhead.UpdateWarhead(deltaTime, this._estimatedTotalAliveTime, EveMissile._missileVelocity, this._inheritedVelocity, EveMissile._inverseBallRotation, this.worldTransform, originShift);
        }
        warhead.Update(context);
      }
      const impactEvent = warhead.CheckImpact(deltaTime, this._estimatedTotalAliveTime, this.target);
      if (impactEvent === EveMissileWarhead.StateChangeEvent.EVT_EXPLODE && this.explosionCallback)
      {
        BlueScriptCallback.from(this.explosionCallback).CallVoid(warhead.GetWarheadID());
      }
    }
    this.RebuildMissileBoundingSphere();
    return true;
  }

  /**
   * Runs inherited visibility first, then each warhead's visibility pass against the missile world transform
   * composed with that warhead's offset, and merges the warheads' LOD levels
   * into the missile's.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} context The frame's update context.
   * @param {mat4} parentTransform The parent transform; identity by default.
   * @returns {boolean} Always true.
   */
  UpdateVisibility(context, parentTransform = EveMissile._identity)
  {
    super.UpdateVisibility(context, parentTransform);
    for (let i = 0; i < this.warheads.length; i++)
    {
      const warhead = this.warheads[i];
      mat4.multiply(EveMissile._warheadTransform, this.worldTransform, warhead.GetCurrentOffsetTransform());
      warhead.UpdateVisibility(context, EveMissile._warheadTransform);
      this.lodLevel = EveLODHelper.MergeLOD(this.lodLevel, warhead.GetLODLevel());
    }
    return true;
  }

  /**
   * Collects inherited visual branches first, then each warhead's renderables.
   *
   * @adapted returns the caller's output array; the existing collectors do not
   *   represent Carbon's impostor-manager argument.
   * @carbon
   * @param {Array} out The list the renderables are appended to.
   * @param {object|null} _impostors The impostor manager; unused.
   * @returns {Array} out
   */
  GetRenderables__Impostors(out, _impostors)
  {
    super.GetRenderables__Impostors(out, null);
    for (let i = 0; i < this.warheads.length; i++)
    {
      const warhead = this.warheads[i];
      warhead.GetRenderables__Impostors(out, null);
    }
    return out;
  }

  /**
   * Writes the missile's world-space bounding sphere, built from the
   * warhead-derived local sphere and the missile world transform.
   *
   * @implemented
   * @carbon
   * @param {vec4} out Receives the world-space sphere as (x, y, z, radius).
   * @returns {boolean} Always true.
   */
  GetBoundingSphere(out)
  {
    vec4.set(EveMissile._localSphere, this.boundingSphereCenter[0], this.boundingSphereCenter[1], this.boundingSphereCenter[2], this.boundingSphereRadius);
    sph3.transformMat4(out, EveMissile._localSphere, this.worldTransform);
    return true;
  }

  /**
   * Recomputes the missile's local bounding sphere as the union of its warheads'
   * local spheres.
   *
   * @implemented
   * @returns {boolean} Always true.
   */
  RebuildMissileBoundingSphere()
  {
    vec4.set(EveMissile._mergedSphere, 0, 0, 0, 0);
    for (let i = 0; i < this.warheads.length; i++)
    {
      const warhead = this.warheads[i];
      if (!warhead.GetLocalBoundingSphere(EveMissile._warheadSphere)) continue;
      sph3.union(EveMissile._mergedSphere, EveMissile._mergedSphere, EveMissile._warheadSphere);
    }
    vec3.set(this.boundingSphereCenter, EveMissile._mergedSphere[0], EveMissile._mergedSphere[1], EveMissile._mergedSphere[2]);
    this.boundingSphereRadius = EveMissile._mergedSphere[3];
    return true;
  }

  /**
   * Returns null: the missile owns no renderable, so each warhead publishes its
   * own per-object record.
   *
   * @adapted The missile owns no renderable; its warheads publish their own backend-neutral records.
   * @carbon
   * @returns {null} Always null.
   */
  GetPerObjectData()
  {
    return null;
  }

  static _zero = vec3.create();
  static _identity = mat4.create();
  static _identityRotation = quat.create();
  static _ballRotation = quat.create();
  static _inverseBallRotation = mat4.create();
  static _missilePosition = vec3.create();
  static _missileVelocity = vec3.create();
  static _targetPosition = vec3.create();
  static _worldPosition = vec3.create();
  static _locatorPosition = vec3.create();
  static _locatorOffset = vec3.create();
  static _locatorTransform = mat4.create();
  static _warheadTransform = mat4.create();
  static _localSphere = vec4.create();
  static _warheadSphere = vec4.create();
  static _mergedSphere = vec4.create();

  /**
   * Carbon: EveMissile::GetDebugOptions (EveMissile.cpp:258-266): the space object's options, "Missiles", then each
   * warhead's.
   *
   * @implemented
   * @param {Tr2DebugRendererOptions} options Debug options to fill.
   * @carbon
   */
  GetDebugOptions(options)
  {
    super.GetDebugOptions(options);
    options.add("Missiles");
    const warheads = this.warheads;
    for (let index = 0; index < warheads.length; index++) warheads[index].GetDebugOptions(options);
  }

  /**
   * Carbon: EveMissile::RenderDebugInfo (EveMissile.cpp:274-293): the space object's, then under "Missiles" a sphere at
   * the missile and each warhead's path from it, and under "Children" each warhead's own.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer Debug renderer to draw into.
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    super.RenderDebugInfo(renderer);

    const warheads = this.warheads;
    if (renderer.HasOption(this, "Missiles"))
    {
      const owner = Tr2DebugObjectReference.create__Object(this);
      renderer.DrawSphere__TransformRadius(owner, this.worldTransform, 50, 10, ITr2DebugRenderer2.Effect.Wireframe, EveMissile._debugColor);
      for (let index = 0; index < warheads.length; index++) warheads[index].RenderDebugInfoFromParent(renderer, this.worldTransform);
    }
    if (renderer.HasOption(this, "Children"))
    {
      for (let index = 0; index < warheads.length; index++) warheads[index].RenderDebugInfo(renderer);
    }
  }

  /** The missile sphere's colour, a literal in Carbon (EveMissile.cpp:280). */
  static _debugColor = Tr2DebugColor.create__Uint32(0xff4444ff);
}

// Native concrete exposure chains EveSpaceObject2.
