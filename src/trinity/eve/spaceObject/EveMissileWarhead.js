import { BeClasses } from "#exposure/registry";
import { exposure as be } from "#be";
import { color } from "#math/color";
import { TriDebugFont } from "../../core/TriDebugTextRenderer.js";
import { Tr2DebugObjectReference } from "../../../blue/interfaces/Tr2DebugObjectReference.js";
import { Tr2DebugColor } from "../../../blue/interfaces/Tr2DebugColor.js";
import { random as carbonRandom } from "#math/random";
// Source: trinity/trinity/Eve/SpaceObject/EveMissileWarhead.h
// Source: trinity/trinity/Eve/SpaceObject/EveMissileWarhead.cpp
import { EveMissileWarheadPerObjectData } from "../../core/rawData/perObjectData/EveMissileWarheadPerObjectData.js";
import { mat4 } from "#math/mat4";
import { perlin1DCarbon } from "#math/noise";
import { num } from "#math/num";
import { quat } from "#math/quat";
import { sph3 } from "#math/sph3";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { type } from "#schema";
import { ShaderType } from "#consts/render-context";
import { EveTransform } from "./EveTransform.js";
import { blue, BlueClasses } from "#blue";
import { Tr2GpuSharedEmitter } from "../../particle/emitter/Tr2GpuSharedEmitter.js";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";
import { State, StateChangeEvent } from "../../generated/eve/spaceObject/enums.js";

/** Carbon's Vector4 temporary in the per-object fill, made once; the Set that receives it consumes it. */
const VECTOR4_SCRATCH = vec4.create();


/**
 * One warhead of a missile: its launch-to-explosion state machine, the
 * noise-perturbed offset path it flies relative to the missile, and the impact
 * test against the target.
 */
@be.define({
  name: "EveMissileWarhead",
  // EveMissileWarhead.h:21: the C++ base list, in Carbon's order.
  inherit: [ EveTransform ],
  // EveMissileWarhead_Blue.cpp:10-46, in Carbon's order.
  interfaces: [ EveTransform ],
  members: [
    [ be.ATTR, "startDataValid", be.READWRITE ],
    [ be.ATTR, "warheadLength", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "warheadRadius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "pathOffset", be.READWRITE ],
    [ be.ATTR, "durationEjectPhase", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "startEjectVelocity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "acceleration", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxExplosionDistance", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "impactSize", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "impactDuration", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "id", be.READWRITE ],
    [ be.ATTR, "explosionPosition", be.READ ],
    [ be.ATTR, "doSpread", be.READWRITE ],
    [ be.ATTR, "targetLocatorID", be.READ ],
    [ be.ATTR, "spriteSet", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "pathOffsetNoiseScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "pathOffsetNoiseSpeed", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "PrepareLaunch", be.WRAP ],
    [ be.METHOD, "Launch", be.WRAP ]
  ],
  chainTo: EveTransform
})
export class EveMissileWarhead extends EveTransform
{
  /** m_pathOffsetNoiseScale (float) [READWRITE, PERSIST] */
  @type.float32 pathOffsetNoiseScale = 0;

  /** m_pathOffsetNoiseSpeed (float) [READWRITE, PERSIST] */
  @type.float32 pathOffsetNoiseSpeed = 1;
  /** m_startDataValid (bool) [READWRITE] */
  @type.boolean startDataValid = false;
  /** m_pathOffset (Vector3) [READWRITE] */
  @type.vec3 pathOffset = vec3.create();

  /** m_maxExplosionDistance (float) [READWRITE, PERSIST] */
  @type.float32 maxExplosionDistance = 40;

  /** m_impactDuration (float) [READWRITE, PERSIST] */
  @type.float32 impactDuration = 0.6;
  /** m_explosionPosition (Vector3) [READ] */
  @type.vec3 explosionPosition = vec3.create();

  /** m_impactSize (float) [READWRITE, PERSIST] */
  @type.float32 impactSize = 0;

  /** m_spriteSet (EveSpriteSetPtr) [READWRITE, PERSIST] */
  @type.object.ref("EveSpriteSet") spriteSet = null;
  /** m_targetLocator (int) [READ] */
  @type.int32 targetLocatorID = -1;

  /** m_durationEjectPhase (float) [READWRITE, PERSIST] */
  @type.float32 durationEjectPhase = 0;
  /** m_doSpread (bool) [READWRITE] */
  @type.boolean doSpread = true;

  /** m_acceleration (float) [READWRITE, PERSIST] */
  @type.float32 acceleration = 1;
  /** m_id (int) [READWRITE] */
  @type.int32 id = -1;

  /** m_startEjectVelocity (float) [READWRITE, PERSIST] */
  @type.float32 startEjectVelocity = 0;

  /** m_warheadLength (float) [READWRITE, PERSIST] */
  @type.float32 warheadLength = 1;

  /** m_warheadRadius (float) [READWRITE, PERSIST] */
  @type.float32 warheadRadius = 1;

  /** @carbon */
  _state = EveMissileWarhead.State.STATE_DELAYED;
  /** @carbon */
  _flyingTime = 0;
  /** @carbon */
  _movement = vec3.create();
  /** m_posLastFrame (Vector3) @carbon */
  _positionLastFrame = vec3.create();
  /** m_lastRelativePosition (Vector3): EveTransform's member in Carbon (EveTransform.h:133); only the warhead uses it. @carbon */
  _lastRelativePosition = vec3.create();
  /** @carbon */
  _currentStartOffset = vec3.create();
  /** @carbon */
  _startOrientation = quat.create();
  /** @carbon */
  _oldEndOffset = vec3.create();
  /** @carbon */
  _currentEndOffset = vec3.create();
  /** @carbon */
  _endOffset = vec3.create();
  /** @carbon */
  _currentOffset = vec3.create();
  /** @carbon */
  _currentOrientation = quat.create();
  /** @carbon */
  _currentEjectVelocity = 0;
  /** @carbon */
  _currentDurationEjectPhase = 0;
  /** @carbon */
  _currentOffsetTransform = mat4.create();
  /** @carbon */
  _finalDestinationTimer = 0;
  /** @carbon */
  _speedModifier = 1.04 - carbonRandom.triRand() * 0.08;
  /** @carbon */
  _finalTargetTime = 0.75 - carbonRandom.triRand() * 0.1;
  /** @carbon */
  _explosionDistance = 0;
  /** @carbon */
  _bombFlightpath = false;
  /** @carbon */
  _lastPositionValid = false;
  /** Stands in for Carbon's `uintptr_t( this ) & 0xfff` noise phase (EveMissileWarhead.cpp:472); JS has no object address. */
  _noisePhase = EveMissileWarhead._nextNoisePhase++ & 0xfff;

  /**
   * Registers the sprite effect independently of launch state and mesh visibility.
   *
   * @implemented
   * @carbon
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer.
   */
  RegisterWithQuadRenderer(quadRenderer)
  {
    if (this.spriteSet) this.spriteSet.RegisterWithQuadRenderer(quadRenderer);
  }

  /**
   * Submits valid, non-dead warhead sprites at the current world transform.
   *
   * @implemented
   * @carbon
   * @param {TriFrustum} _frustum Unused.
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer.
   */
  AddQuadsToQuadRenderer(_frustum, quadRenderer)
  {
    if (!this.startDataValid || this._state === EveMissileWarhead.State.STATE_DEAD) return;
    if (this.spriteSet) this.spriteSet.AddToQuadRenderer(quadRenderer, this.worldTransform, 1, 1, null, 0);
  }

  /**
   * Resets the warhead to its pre-launch state and re-rolls the randomized
   * explosion distance, speed modifier and final-target timing that vary this
   * flight.
   *
   * @implemented
   */
  PrepareLaunch()
  {
    this._currentEjectVelocity = this.startEjectVelocity;
    this._currentDurationEjectPhase = this.durationEjectPhase;
    const distance = this.maxExplosionDistance - carbonRandom.triRand() * this.maxExplosionDistance * 0.5;
    this._explosionDistance = distance * distance;
    this._state = EveMissileWarhead.State.STATE_DELAYED;
    this._flyingTime = 0;
    vec3.set(this._currentStartOffset, 0, 0, 0);
    quat.identity(this._startOrientation);
    this.startDataValid = false;
    vec3.set(this._oldEndOffset, 0, 0, 0);
    vec3.set(this._currentEndOffset, 0, 0, 0);
    vec3.set(this._endOffset, 0, 0, 0);
    vec3.set(this._currentOffset, 0, 0, 0);
    quat.identity(this._currentOrientation);
    this._finalDestinationTimer = 0;
    this.targetLocatorID = -1;
    vec3.set(this.explosionPosition, 0, 0, 0);
    mat4.identity(this._currentOffsetTransform);
    this._speedModifier = 1.04 - carbonRandom.triRand() * 0.08;
    this._finalTargetTime = 0.75 - carbonRandom.triRand() * 0.1;
    this._bombFlightpath = false;
    this._lastPositionValid = false;
  }

  /**
   * Latches the launch transform as the warhead's start offset and orientation
   * and marks the start data valid, which releases the state machine from its
   * delayed state.
   *
   * @implemented
   * @param {mat4} startTransform The launch transform in the missile's space.
   */
  Launch(startTransform)
  {
    mat4.getRotation(this._startOrientation, startTransform);
    vec3.set(this._currentStartOffset, startTransform[12], startTransform[13], startTransform[14]);
    quat.copy(this._currentOrientation, this._startOrientation);
    vec3.copy(this._currentOffset, this._currentStartOffset);
    this.startDataValid = true;
    this._lastPositionValid = false;
  }

  /**
   * Sets the destination offset the warhead flies toward; on a target switch it
   * also snapshots the previous destination and flight time so the change is
   * blended in rather than snapped.
   *
   * @implemented
   * @carbon
   * @param {mat4} endTransform The destination transform; only its translation is read.
   * @param {boolean} switchLocators Whether the target locator changed.
   */
  UpdateEndTransform(endTransform, switchLocators)
  {
    vec3.set(this._endOffset, endTransform[12], endTransform[13], endTransform[14]);
    if (switchLocators)
    {
      this._finalDestinationTimer = this._flyingTime;
      vec3.copy(this._oldEndOffset, this._currentEndOffset);
    }
  }

  /**
   * Advances the delayed/launch/ejecting/tracking state machine by one frame, picking a damage locator when tracking begins and again at the spread-to-final switch.
   *
   * @implemented
   * @param {number} deltaTime Seconds since the last update.
   * @param {number} estimatedTotalAliveTime The missile's estimated flight time in seconds.
   * @param {ITriTargetable|null} target The target; null flies a bomb path.
   * @returns {number} The state-change event the missile must act on, or EVT_NONE.
   * @carbon
   */
  UpdateState(deltaTime, estimatedTotalAliveTime, target)
  {
    this._bombFlightpath = !target;
    let event = EveMissileWarhead.StateChangeEvent.EVT_NONE;
    const totalFlyingTime = Math.max((Number(estimatedTotalAliveTime) + 0.1) * this._speedModifier, Number.EPSILON);
    const flight = clamp01(this._flyingTime / totalFlyingTime);
    switch (this._state)
    {
      case EveMissileWarhead.State.STATE_DELAYED:
        if (this.startDataValid) this._state = EveMissileWarhead.State.STATE_LAUNCH;
        break;
      case EveMissileWarhead.State.STATE_LAUNCH:
        this.EnableParticleEmitting(true);
        this._state = EveMissileWarhead.State.STATE_EJECTING;
        break;
      case EveMissileWarhead.State.STATE_EJECTING:
        this._currentDurationEjectPhase -= Number(deltaTime);
        if (this._currentDurationEjectPhase <= 0)
        {
          this._currentDurationEjectPhase = 0;
          this._state = EveMissileWarhead.State.STATE_START_TRACKING;
        }
        break;
      case EveMissileWarhead.State.STATE_START_TRACKING:
        this.targetLocatorID = target ? target.GetGoodDamageLocatorIndex(this.GetWorldPosition(EveMissileWarhead._positionNow)) : -1;
        this._state = estimatedTotalAliveTime >= 5 && this.doSpread
          ? EveMissileWarhead.State.STATE_TRACKING_SPREAD
          : EveMissileWarhead.State.STATE_TRACKING_FINAL;
        break;
      case EveMissileWarhead.State.STATE_TRACKING_SPREAD:
        if (flight >= this._finalTargetTime)
        {
          this.targetLocatorID = target ? target.GetGoodDamageLocatorIndex(this.GetWorldPosition(EveMissileWarhead._positionNow)) : -1;
          event = EveMissileWarhead.StateChangeEvent.EVT_SWITCH_TARGET;
          this._state = EveMissileWarhead.State.STATE_TRACKING_FINAL;
        }
        break;
      case EveMissileWarhead.State.STATE_EXPLODED:
        this._state = EveMissileWarhead.State.STATE_DEAD;
        break;
      default:
        break;
    }
    return event;
  }

  /**
   * Tests the final tracking segment for a hit on the target - or detonates
   * immediately when there is no target - recording the explosion position and
   * spawning an impact on the target when impactSize is set.
   *
   * Carbon EveMissileWarhead.cpp:420-464. A timed-out flight (the previous
   * frame's flight fraction reached 1) detonates without querying the target,
   * so the explosion stays at the warhead; the target is queried only while
   * the flight is still running. The warhead is EXPLODED before the target
   * creates its impact. The flight fraction uses Carbon's TriClamp
   * (TriMath.cpp:896-902) with no denominator floor: a negative estimated
   * flying time clamps the fraction to 0 rather than timing out.
   *
   * @adapted the targetable's output position is its last argument instead of
   *   its first, because JavaScript has no reference parameters.
   * @param {number} deltaTime Seconds since the last update.
   * @param {number} estimatedTotalAliveTime The missile's estimated flight time in seconds.
   * @param {ITriTargetable|null} target The target; null detonates at once.
   * @returns {number} EVT_EXPLODE when the warhead detonated this frame, otherwise EVT_NONE.
   * @carbon
   */
  CheckImpact(deltaTime, estimatedTotalAliveTime, target)
  {
    if (this._state !== EveMissileWarhead.State.STATE_TRACKING_FINAL || this.id < 0) return EveMissileWarhead.StateChangeEvent.EVT_NONE;
    const totalFlyingTime = (estimatedTotalAliveTime + 0.1) * this._speedModifier;
    const flight = num.clamp((this._flyingTime - deltaTime) / totalFlyingTime, 0, 1);
    const positionNow = this.GetWorldPosition(EveMissileWarhead._positionNow);
    if (!target)
    {
      vec3.copy(this.explosionPosition, positionNow);
      this._state = EveMissileWarhead.State.STATE_EXPLODED;
      return EveMissileWarhead.StateChangeEvent.EVT_EXPLODE;
    }

    vec3.subtract(EveMissileWarhead._positionLast, positionNow, this._movement);
    vec3.copy(EveMissileWarhead._targetPosition, positionNow);
    if (flight >= 1 || target.GetImpactPosition(this.targetLocatorID, EveMissileWarhead._positionLast, positionNow, this._explosionDistance, EveMissileWarhead._targetPosition))
    {
      vec3.copy(this.explosionPosition, positionNow);
      this._state = EveMissileWarhead.State.STATE_EXPLODED;
      vec3.subtract(EveMissileWarhead._impactDirection, EveMissileWarhead._targetPosition, positionNow);
      if (vec3.dot(EveMissileWarhead._impactDirection, this._movement) < 0) vec3.copy(this.explosionPosition, EveMissileWarhead._targetPosition);
      if (this.impactSize > 0)
      {
        vec3.negate(EveMissileWarhead._impactDirection, this._movement);
        target.CreateImpact(this.targetLocatorID, EveMissileWarhead._impactDirection, this.impactDuration, this.impactSize);
      }
      return EveMissileWarhead.StateChangeEvent.EVT_EXPLODE;
    }
    return EveMissileWarhead.StateChangeEvent.EVT_NONE;
  }

  /**
   * Samples the Perlin path offset for the current flight time, runs the
   * base update passes, and recomputes the per-frame movement vector that impact
   * direction and orientation depend on; the noise phase is a stable
   * per-instance sequence rather than Carbon's pointer-derived one.
   *
   * @adapted Carbon's pointer-derived Perlin phase is replaced with a stable per-instance 12-bit sequence.
   * @carbon
   * @param {EveUpdateContext} context The frame's update context; supplies the origin shift.
   */
  Update__UpdateContext(context)
  {
    const position = this._flyingTime * this.pathOffsetNoiseSpeed + this._noisePhase;
    this.pathOffset[0] = perlin1DCarbon(position, 1.1, 2, 3) * this.pathOffsetNoiseScale;
    this.pathOffset[1] = perlin1DCarbon(position + 10.1, 1.1, 2, 3) * this.pathOffsetNoiseScale;
    this.pathOffset[2] = perlin1DCarbon(position + 18.3, 1.1, 2, 3) * this.pathOffsetNoiseScale;
    vec3.subtract(this._positionLastFrame, this._positionLastFrame, context.GetOriginShift());
    super.Update__UpdateContext(context);
    this.GetWorldPosition(EveMissileWarhead._positionNow);
    vec3.subtract(this._movement, EveMissileWarhead._positionNow, this._positionLastFrame);
    vec3.copy(this._positionLastFrame, EveMissileWarhead._positionNow);
  }

  /**
   * Integrates one frame of flight - eject velocity, inherited ship velocity,
   * start-to-destination interpolation shaped by acceleration, the noise path
   * offset and the bomb falloff - then rebuilds the warhead's offset transform
   * and slerps its orientation toward the direction of travel.
   *
   * @adapted Flight produces only the offset transform; visibility publishes world placement. Per-object data uses fresh CPU records instead of persistent native buffer invalidation.
   * @carbon
   * @param {number} deltaTime Seconds since the last update; 0 when not a number.
   * @param {number} estimatedTotalAliveTime The missile's estimated flight time in seconds.
   * @param {vec3} currentBallVelocity The missile ball's velocity.
   * @param {vec3} currentInheritedVelocity The velocity inherited from the launching ship.
   * @param {mat4} inverseBallRotation The inverse of the missile ball's rotation.
   * @param {mat4} missileTransform The missile's world transform.
   * @param {vec3} originShift The frame's origin shift; zero by default.
   */
  UpdateWarhead(deltaTime, estimatedTotalAliveTime, currentBallVelocity, currentInheritedVelocity, inverseBallRotation, missileTransform, originShift = EveMissileWarhead._zero)
  {
    const dt = Number(deltaTime) || 0;
    vec3.set(EveMissileWarhead._ejectVelocity, 0, 0, this._currentEjectVelocity);
    vec3.transformQuat(EveMissileWarhead._ejectVelocity, EveMissileWarhead._ejectVelocity, this._startOrientation);
    transformNormal(EveMissileWarhead._globalBallVelocity, currentBallVelocity, inverseBallRotation);
    if (this._state >= EveMissileWarhead.State.STATE_START_TRACKING) this._flyingTime += dt;

    const totalFlyingTime = Math.max((Number(estimatedTotalAliveTime) + 0.1) * this._speedModifier, Number.EPSILON);
    const flight = clamp01(this._flyingTime / totalFlyingTime);
    const quickFlight = clamp01(3 * flight);
    if (this._state >= EveMissileWarhead.State.STATE_EJECTING) vec3.scaleAndAdd(this._currentStartOffset, this._currentStartOffset, EveMissileWarhead._ejectVelocity, dt);
    vec3.scaleAndAdd(this._currentStartOffset, this._currentStartOffset, currentInheritedVelocity, dt);

    const denominator = totalFlyingTime - this._finalDestinationTimer;
    const targetTime = denominator ? clamp01((this._flyingTime - this._finalDestinationTimer) / denominator) : 1;
    vec3.scale(EveMissileWarhead._modifiedOldOffset, this._oldEndOffset, 1 - clamp01(targetTime * 2));
    vec3.lerp(this._currentEndOffset, EveMissileWarhead._modifiedOldOffset, this._endOffset, targetTime);
    vec3.lerp(this._currentOffset, this._currentStartOffset, this._currentEndOffset, Math.pow(flight, 1 + this.acceleration));

    vec3.scale(EveMissileWarhead._globalBallVelocity, EveMissileWarhead._globalBallVelocity, 1 - flight);
    vec3.scaleAndAdd(this._currentStartOffset, this._currentStartOffset, EveMissileWarhead._globalBallVelocity, -dt);
    this._currentEjectVelocity = this.startEjectVelocity * (1 - Math.pow(quickFlight, 1 + this.acceleration));
    vec3.scaleAndAdd(this._currentOffset, this._currentOffset, this.pathOffset, Math.sin(Math.PI * flight) ** 2);
    if (this._bombFlightpath) vec3.scale(this._currentOffset, this._currentOffset, (1 - quickFlight) ** 2);

    vec3.transformMat4(EveMissileWarhead._relativePosition, this._currentOffset, missileTransform);
    vec3.subtract(EveMissileWarhead._translation, this._lastRelativePosition, EveMissileWarhead._relativePosition);
    vec3.add(EveMissileWarhead._translation, EveMissileWarhead._translation, originShift);
    vec3.copy(this._lastRelativePosition, EveMissileWarhead._relativePosition);
    if (this._lastPositionValid && this.startDataValid)
    {
      const distanceSquared = vec3.squaredLength(EveMissileWarhead._translation);
      if (distanceSquared > 0)
      {
        transformNormal(EveMissileWarhead._translation, EveMissileWarhead._translation, inverseBallRotation);
        mat4.arcFromForward(EveMissileWarhead._orientationMatrix, EveMissileWarhead._translation);
        mat4.getRotation(EveMissileWarhead._orientationNow, EveMissileWarhead._orientationMatrix);
        if (distanceSquared < 1)
        {
          quat.slerp(this._currentOrientation, this._currentOrientation, EveMissileWarhead._orientationNow, distanceSquared);
          quat.normalize(this._currentOrientation, this._currentOrientation);
        }
        else quat.copy(this._currentOrientation, EveMissileWarhead._orientationNow);
      }
    }
    else this._lastPositionValid = true;

    mat4.fromRotationTranslation(this._currentOffsetTransform, this._currentOrientation, this._currentOffset);
  }

  /**
   * Enables only native shared GPU emitters, including those of children whose
   * Blue exposure maps EveTransform.
   *
   * @implemented
   * @carbon
   * @param {boolean} enable Whether the shared GPU emitters emit.
   */
  EnableParticleEmitting(enable)
  {
    for (const child of this.children)
    {
      if (blue.classes.QueryThisInterface(child, EveTransform, child.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) === null) continue;
      for (const emitter of child.particleEmitters)
      {
        if (BeClasses.DynamicCast(emitter, Tr2GpuSharedEmitter)) emitter.Enable(enable);
      }
    }
    for (const emitter of this.particleEmitters)
    {
      if (BeClasses.DynamicCast(emitter, Tr2GpuSharedEmitter)) emitter.Enable(enable);
    }
  }

  /**
   * Carbon EveMissileWarhead::UpdateVisibility (cpp:109-157), which does not
   * call EveTransform's: not visible until the start data is valid and the
   * warhead alive; LOW lod when hidden on low quality or not displayed;
   * otherwise visible, the view-dependent data updated from the parent, and
   * the lod raised from the bounding sphere's pixel size - HIGH from the
   * medium-detail threshold, MEDIUM from the VISIBILITY threshold (Carbon:
   * the warhead mesh is hidden entirely at LOW, so the low-detail threshold
   * is not used). Returns the visibility.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} context The frame's update context; supplies the frustum and detail thresholds.
   * @param {mat4} parentTransform The parent transform for the view-dependent data.
   * @returns {boolean} Whether the warhead is visible.
   */
  UpdateVisibility(context, parentTransform)
  {
    this._isVisible = false;
    if (!this.startDataValid || this._state === EveMissileWarhead.State.STATE_DEAD) return false;

    this.lodLevel = EveTransform.Tr2Lod.TR2_LOD_LOW;
    if ((this.hideOnLowQuality && Tr2Renderer.IsLowQuality()) || !this.display) return false;

    const frustum = context.GetFrustum();
    this._isVisible = true;
    this.UpdateViewDependentData(frustum, parentTransform);

    if (this.mesh)
    {
      const sphere = EveMissileWarhead._visibilitySphere;
      if (this.GetBoundingSphere(sphere) && frustum.IsSphereVisible(sphere))
      {
        const size = frustum.GetPixelSizeAccross(sphere);
        if (size >= context.GetMediumDetailThreshold()) this.lodLevel = EveTransform.Tr2Lod.TR2_LOD_HIGH;
        else if (size >= context.GetVisibilityThreshold()) this.lodLevel = EveTransform.Tr2Lod.TR2_LOD_MEDIUM;
      }
    }
    return this._isVisible;
  }

  /**
   * Appends the warhead mesh; nothing is appended while the warhead is
   * invisible or at low LOD. The sprite set is NOT gathered here: Carbon's
   * EveMissileWarhead::GetRenderables never touches it, and EveSpriteSet has
   * no GetRenderables at all - attachments render through the batch path.
   *
   * @implemented
   * @carbon
   * @param {Array} out The list the warhead is appended to.
   * @param {object|null} _impostors The impostor manager; unused.
   * @returns {Array} out
   */
  GetRenderables__Impostors(out, _impostors)
  {
    if (!this._isVisible || this.lodLevel <= EveTransform.Tr2Lod.TR2_LOD_LOW) return out;
    if (this.mesh) out.push(this);
    return out;
  }

  /**
   * Writes the world-space sphere enclosing the warhead body, sized and centred
   * from warheadLength.
   *
   * @implemented
   * @carbon
   * @param {vec4} out Receives the world-space sphere as (x, y, z, radius).
   * @returns {boolean} Always true.
   */
  GetBoundingSphere(out)
  {
    vec4.set(EveMissileWarhead._localSphere, 0, 0, this.warheadLength * 0.5, this.warheadLength * 0.5);
    sph3.transformMat4(out, EveMissileWarhead._localSphere, this.worldTransform);
    return true;
  }

  /**
   * Writes the warhead body sphere in the missile's space, which the missile
   * unions into its own bounding sphere.
   *
   * @implemented
   * @carbon
   * @param {vec4} out Receives the sphere in the missile's space as (x, y, z, radius).
   * @returns {boolean} Always true.
   */
  GetLocalBoundingSphere(out)
  {
    vec4.set(EveMissileWarhead._localSphere, 0, 0, this.warheadLength * 0.5, this.warheadLength * 0.5);
    sph3.transformMat4(out, EveMissileWarhead._localSphere, this._currentOffsetTransform);
    return true;
  }

  /**
   * Returns the warhead's live offset transform relative to the missile; it is
   * the warhead's own matrix and is rewritten by the next flight update.
   *
   * @implemented
   * @carbon
   * @returns {mat4} The live offset transform.
   */
  GetCurrentOffsetTransform()
  {
    return this._currentOffsetTransform;
  }

  /**
   * Returns the damage locator index this warhead is tracking, or -1 when none
   * has been chosen.
   *
   * @implemented
   * @carbon
   * @returns {number} The damage locator index, or -1.
   */
  GetTargetLocator()
  {
    return this.targetLocatorID;
  }

  /**
   * Overrides the damage locator index this warhead tracks.
   *
   * @implemented
   * @carbon
   * @param {number} locator The damage locator index, read as a 32-bit integer.
   */
  SetTargetLocator(locator)
  {
    this.targetLocatorID = Number(locator) | 0;
  }

  /**
   * Returns the current flight state, one of EveMissileWarhead.State.
   *
   * @implemented
   * @carbon
   * @returns {number} An EveMissileWarhead.State value.
   */
  GetState()
  {
    return this._state;
  }

  /**
   * Returns the authored warhead id, which the missile passes to the explosion
   * callback.
   *
   * @implemented
   * @carbon
   * @returns {number} The warhead id.
   */
  GetWarheadID()
  {
    return this.id;
  }

  /**
   * Allocates the warhead's per-object record and sets the world transform and
   * the radius/length pair the shader needs; the record carries values only,
   * never GPU resources.
   *
   * @adapted A fresh CPU record encodes the world and missile size fields instead of invalidating persistent native per-object buffers.
   * @carbon
   * @param {ITriRenderBatchAccumulator} accumulator The accumulator the record is allocated from.
   * @returns {EveMissileWarheadPerObjectData} The filled record.
   */
  GetPerObjectData(accumulator)
  {
    const record = EveMissileWarheadPerObjectData.alloc(accumulator);
    const data = record.vs;
    data.SetAndTranspose("world", this.worldTransform);
    data.Set("missileSize", vec4.set(VECTOR4_SCRATCH, this.warheadRadius, this.warheadLength, 0, 0));
    return record;
  }

  /**
   * Carbon GetPerObjectDataSize (EveMissileWarhead.cpp:617-628): zero for the
   * pixel stage, else the 64-byte world matrix plus the 16-byte missile-size
   * vector. A pure size contract that must match UpdatePerObjectBuffer's
   * layout below.
   *
   * @implemented
   * @carbon
   * @param {number} shaderType A ShaderType value.
   * @returns {number} 0 for the pixel stage, otherwise 80.
   */
  GetPerObjectDataSize(shaderType)
  {
    return shaderType === ShaderType.PIXEL_SHADER ? 0 : 64 + 16;
  }

  /**
   * Carbon UpdatePerObjectBuffer (cpp:630-641): packs Transpose(world) then
   * Vector4(warheadRadius, warheadLength, 0, 0) into caller-owned CPU staging
   * bytes for every non-pixel stage. No AL object is touched here; the upload
   * happens on the engine side of the boundary.
   *
   * @implemented
   * @param {number} shaderType A ShaderType value.
   * @param {number} _size Caller's byte budget (Carbon ignores it too).
   * @param {DataView} data Caller-owned staging view, little-endian.
   * @carbon
   */
  UpdatePerObjectBuffer(shaderType, _size, data)
  {
    if (shaderType === ShaderType.PIXEL_SHADER) return;

    mat4.transpose(EveMissileWarhead._transposedWorld, this.worldTransform);
    for (let i = 0; i < 16; i++)
    {
      data.setFloat32(i * 4, EveMissileWarhead._transposedWorld[i], true);
    }
    data.setFloat32(64, this.warheadRadius, true);
    data.setFloat32(68, this.warheadLength, true);
    data.setFloat32(72, 0, true);
    data.setFloat32(76, 0, true);
  }

  /** @carbon */
  static State = State;

  /** @carbon */
  static StateChangeEvent = StateChangeEvent;

  static _nextNoisePhase = 1;
  static _transposedWorld = mat4.create();
  static _zero = vec3.create();
  static _localSphere = vec4.create();

  /** UpdateVisibility's world sphere (GetBoundingSphere writes through _localSphere). */
  static _visibilitySphere = vec4.create();
  static _positionNow = vec3.create();
  static _positionLast = vec3.create();
  static _targetPosition = vec3.create();
  static _impactDirection = vec3.create();
  static _ejectVelocity = vec3.create();
  static _globalBallVelocity = vec3.create();
  static _modifiedOldOffset = vec3.create();
  static _relativePosition = vec3.create();
  static _translation = vec3.create();
  static _orientationNow = quat.create();
  static _orientationMatrix = mat4.create();

  /**
   * Carbon: EveMissileWarhead::RenderDebugInfoFromParent (EveMissileWarhead.cpp:643-680): a line from the missile to
   * the warhead in a colour drawn from the CRT stream seeded by the warhead, a grey line on to its current end offset,
   * and its state's name as text ("UNKNOWN" for a state Carbon does not name).
   *
   * @adapted the CRT is seeded with the warhead's guid, where Carbon seeds it with the warhead's address.
   * @param {ITr2DebugRenderer2} renderer Debug renderer to draw into.
   * @param {mat4} transform The missile's world transform.
   * @carbon
   */
  RenderDebugInfoFromParent(renderer, transform)
  {
    carbonRandom.crtSrand(this.GetGuid());
    const argb = (0xff000000 + carbonRandom.crtRand() % 0x00ffffff) >>> 0;

    const scratch = EveMissileWarhead.scratch, vec3_0 = scratch.vec3_0, vec3_1 = scratch.vec3_1, color_0 = scratch.color_0;
    const owner = Tr2DebugObjectReference.create__Object(this);
    const position = this.GetWorldPosition(vec3_0);
    renderer.DrawLine(owner, mat4.getTranslation(vec3_1, transform), position, Tr2DebugColor.create__Uint32(argb));
    renderer.DrawLine(owner, position, vec3.transformMat4(vec3_1, this._currentEndOffset, transform), EveMissileWarhead._debugGrey);
    renderer.DrawText(TriDebugFont.TRI_DBG_FONT_MEDIUM, position, color.fromARGB(color_0, argb), EveMissileWarhead._stateNames[this._state] ?? "UNKNOWN");
  }

  /** The names Carbon's RenderDebugInfoFromParent prints, by state (EveMissileWarhead.cpp:650-676). */
  static _stateNames = [ "STATE_DELAYED", "STATE_LAUNCH", "STATE_EJECTING", "STATE_START_TRACKING", "STATE_TRACKING_SPREAD",
    "STATE_TRACKING_FINAL", "STATE_EXPLODED" ];

  /** The end-offset line's colour, a literal in Carbon (EveMissileWarhead.cpp:648). */
  static _debugGrey = Tr2DebugColor.create__Uint32(0xff999999);

  /** Scratch: the warhead's position, a missile point, and the text colour. */
  static scratch = { vec3_0: vec3.create(), vec3_1: vec3.create(), color_0: color.create() };
}

/** Clamps a numeric flight fraction to the unit interval. */
function clamp01(value)
{
  return Math.max(0, Math.min(1, Number(value) || 0));
}

/** Applies only the linear part of a column-vector matrix to a required direction. */
function transformNormal(out, vector, matrix)
{
  const x = vector[0];
  const y = vector[1];
  const z = vector[2];
  out[0] = matrix[0] * x + matrix[4] * y + matrix[8] * z;
  out[1] = matrix[1] * x + matrix[5] * y + matrix[9] * z;
  out[2] = matrix[2] * x + matrix[6] * y + matrix[10] * z;
  return out;
}

// Native concrete exposure chains EveTransform.
