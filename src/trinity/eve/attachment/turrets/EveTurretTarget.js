import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/Turret/EveTurretTarget.h
// Source: trinity/trinity/Eve/Turret/EveTurretTarget.cpp
import { vec3 } from "#math/vec3";
import { type } from "#schema";
import { ImpactConfiguration } from "../../../generated/include/enums.js";
import { blue, CcpTime } from "#blue";
import { ITriTargetable } from "../../../core/ITriTargetable.js";
import { IWorldPosition } from "../../../core/IWorldPosition.js";


/**
 * Maximum firing-time offset between turrets; godma reads it back through
 * GetShotTimeVariance as the window grouping shots into one damage message
 * (Carbon EveTurretTarget.h:9-11, moved from EveTurretSet.h in trinity 89f5a177).
 */
export const EVE_TURRET_RANDOM_DELAY_MAX = 0.6;


/**
 * Tracks what a turret set is shooting at: the chosen damage locator, the
 * resolved impact and miss positions, and the queue of hit/miss results the
 * server has sent.
 */
@be.define({
  name: "EveTurretTarget",
  // EveTurretTarget.h:28-29: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveTurretTarget_Blue.cpp:10-36, in Carbon's order.
  members: [
    [ be.ATTR, "locator", be.READ ],
    [ be.ATTR, "position", be.READ ],
    [ be.ATTR, "targetPosition", be.READ ],
    [ be.ATTR, "positionOld", be.READ ],
    [ be.ATTR, "positionOldInfluence", be.READ ],
    [ be.ATTR, "behaviour", be.READ ],
    [ be.METHOD, "SetShotMissed", be.WRAP ],
    [ be.METHOD, "GetLastShotTime", be.WRAP ],
    [ be.METHOD, "GetShotTimeVariance", be.WRAP ],
    [ be.METHOD, "MissQueueSize", be.WRAP ]
  ]
})
export class EveTurretTarget extends IRoot
{
  /** m_targetPosition (Vector3) [READ] */
  @type.vec3
  targetPosition = vec3.create();
  /** m_impactBehaviour (ImpactBehaviour::Type) [READ] */
  @type.int32
  @type.enum("trinity.ImpactBehaviour")
  behaviour = 0;
  /** m_positionOldInfluence (float) [READ] */
  @type.float32
  positionOldInfluence = -1;
  /** m_trackingPosition (Vector3) [READ] */
  @type.vec3
  position = vec3.create();
  /** m_positionOld (Vector3) [READ] */
  @type.vec3
  positionOld = vec3.create();
  /** m_locator (int) [READ] */
  @type.int32
  locator = -1;

  /** m_object (ITriTargetablePtr) @carbon */
  _targetable = null;
  /** m_objectPos (IWorldPositionPtr) @carbon */
  _worldPositionObject = null;
  /** @carbon */
  _impactLength = -1;
  /** @carbon */
  _impactDelay = -1;
  /** @carbon */
  _impactID = -1;
  /** @carbon */
  _positionMiss = vec3.create();
  /** @carbon */
  _missQueue = [];
  /** m_lastShotIsMiss (bool) @carbon */
  _lastShotMissed = false;
  /** @carbon */
  _lastShotTime = 0;
  /** @carbon */
  _laserMissBehaviour = false;
  /** m_projectileMissBehaviour (bool) @carbon */
  _projectileMissBehaviour = false;
  /** @carbon */
  _impactSize = 0;
  /** @carbon */
  _randomMissDistanceOffset = 0.5;
  /** @carbon */
  _randomMissPositionOffset = vec3.create();

  // Carbon m_fadeOnLocatorChange (EveTurretTarget.h:92) - default off; only
  // EveChildTurret enables it, so ship turrets keep the snap behaviour.
  /** @carbon */
  _fadeOnLocatorChange = false;

  /**
   * The targetable record this tracker is following, or null when it has no
   * target.
   *
   * @implemented
   * @carbon
   * @returns {ITriTargetable|null} The target, or null.
   */
  GetTargetable()
  {
    return this._targetable;
  }

  /**
   * Accepts an object as the target only when its class maps ITriTargetable and
   * IWorldPosition (Carbon EveTurretTarget.cpp:69-79); a change to a different
   * object seeds the position blend so tracking eases off the previous target.
   * Null clears the target (cpp:62-67). Returns whether the object was accepted.
   *
   * @implemented
   * @carbon
   * @param {ITriTargetable|null} object The object to follow; null clears the target.
   * @returns {boolean} True when the object was accepted or the target cleared.
   */
  SetTargetable(object)
  {
    if (!object)
    {
      this._targetable = null;
      this._worldPositionObject = null;
      return true;
    }
    // Carbon EveTurretTarget.cpp:69-79: QueryInterface for ITriTargetable, then IWorldPosition.
    if (blue.classes.QueryThisInterface(object, ITriTargetable, object.constructor) === null) return false;
    if (blue.classes.QueryThisInterface(object, IWorldPosition, object.constructor) === null) return false;
    if (object !== this._targetable)
    {
      this._targetable = object;
      this._worldPositionObject = object;
      vec3.copy(this.positionOld, this.position);
      this.positionOldInfluence = 1;
    }
    return true;
  }

  /**
   * The damage locator index currently being fired at, or -1 when not firing.
   *
   * @implemented
   * @carbon
   * @returns {number} The damage locator index, or -1.
   */
  GetLocator()
  {
    return this.locator;
  }

  /**
   * Smooths the aim over locator changes instead of snapping (Carbon
   * EveTurretTarget.cpp:104-111): firing at or leaving a locator seeds the
   * position blend from the current tracking position.
   *
   * @implemented
   * @carbon
   * @param {boolean} fade Whether locator changes blend the aim.
   */
  SetFadeOnLocatorChange(fade)
  {
    this._fadeOnLocatorChange = !!fade;
  }

  /**
   * Begins a shot at a locator: rolls this burst's random miss distance and
   * offset, and, when the shot is not a queued miss and an impact size is
   * authored, either creates the impact immediately (zero delay under
   * damage-locator behaviour) or arms it to be created once delay elapses.
   *
   * Random draws delegate to the matching generator in global/math/random.js.
   * Vector outputs use the org-standard out-last convention.
   * Carbon: EveTurretTarget::StartFireAtLocator (trinity/trinity/Eve/Turret/EveTurretTarget.cpp:117-162).
   *
   * @adapted
   * @carbon
   * @param {number} locator The damage locator index, read as a 32-bit integer.
   * @param {number} delay Seconds until the impact is created; 0 creates it now.
   * @param {number} length The impact lifetime; negative values become 0.
   * @param {vec3} source The firing position.
   */
  StartFireAtLocator(locator, delay, length, source)
  {
    this.locator = Number(locator) | 0;
    // Carbon EveTurretTarget.cpp:122-126: fading turrets blend out of the
    // CURRENT tracking position when the locator changes.
    if (this._fadeOnLocatorChange)
    {
      vec3.copy(this.positionOld, this.position);
      this.positionOldInfluence = 1;
    }
    this._randomMissDistanceOffset = carbonRandom.triFloatRandom01();
    const u = carbonRandom.triFloatRandom01();
    const v = carbonRandom.triFloatRandom01();
    const phi = u * 3.14159 * 2;
    const theta = Math.acos(1 - Math.sqrt(v)) * 2;
    const sinPhi = Math.sin(phi) * 3;
    vec3.set(this._randomMissPositionOffset, sinPhi * Math.cos(theta), Math.cos(phi) * 3, sinPhi * Math.sin(theta));
    this._impactID = -1;

    if (!this.PopShotMissed() && this._impactSize > 0 && this._targetable)
    {
      this._impactLength = Math.max(Number(length), 0);
      this._impactDelay = Number(delay);
      if (this._impactDelay === 0)
      {
        this.GetImpactPosition(source, this.targetPosition);
        if (this.behaviour === EveTurretTarget.ImpactBehaviour.DAMAGE_LOCATOR)
        {
          vec3.subtract(EveTurretTarget._direction, source, this.targetPosition);
          this._impactID = this._targetable.CreateImpact(this.locator, EveTurretTarget._direction, this._impactLength, this._impactSize);
          this._impactDelay = -1;
        }
      }
    }
  }

  /**
   * Ends firing: clears the locator, the position blend, the current miss state
   * and every queued shot result.
   *
   * @implemented
   * @carbon
   */
  StopFireAtLocator()
  {
    this.locator = -1;
    // Carbon EveTurretTarget.cpp:172-180: fading turrets ease out of the
    // last tracking position; others snap by disabling the blend.
    if (this._fadeOnLocatorChange)
    {
      vec3.copy(this.positionOld, this.position);
      this.positionOldInfluence = 1;
    }
    else
    {
      this.positionOldInfluence = -1;
    }
    this._lastShotMissed = false;
    this._missQueue.length = 0;
  }

  /**
   * Resolves the world impact point for the current locator into out according
   * to the impact behaviour (cpp:192-218): the damage locator, falling back to the
   * target's world position beyond one AU; the target's centre; or the target's
   * shield-ellipsoid intercept, falling back to the damage locator from inside it.
   *
   * @adapted Targetable output parameters use CarbonEngineJS's out-last calling convention.
   * @carbon
   * @param {vec3} source The firing position.
   * @param {vec3} out Receives the impact point.
   * @returns {vec3} out
   */
  GetImpactPosition(source, out)
  {
    if (!this._targetable) return out;
    if (this.behaviour === EveTurretTarget.ImpactBehaviour.DAMAGE_LOCATOR)
    {
      this._targetable.GetDamageLocatorPosition(this.locator, true, out);
      // AU squared (EveTurretTarget.cpp:199).
      if (vec3.squaredLength(out) > 2.2379561604e22) this._worldPositionObject.GetWorldPosition(out);
    }
    else if (this.behaviour === EveTurretTarget.ImpactBehaviour.CENTER)
    {
      this._worldPositionObject.GetWorldPosition(out);
    }
    else if (this.behaviour === EveTurretTarget.ImpactBehaviour.SHIELD_ELLIPSOID)
    {
      this._worldPositionObject.GetWorldPosition(EveTurretTarget._worldPosition);
      // Inside the shield ellipsoid there is no intercept (cpp:210-214).
      if (!this._targetable.GetImpactPosition(this.locator, source, EveTurretTarget._worldPosition, 0, out))
      {
        this._targetable.GetDamageLocatorPosition(this.locator, true, out);
      }
    }
    return out;
  }

  /**
   * Advances the target for the frame: recomputes the impact point, extends the
   * miss point far past the target along the miss direction (a fixed 250 km for
   * lasers, distance-relative otherwise), maintains an in-flight impact under
   * damage-locator behaviour, and blends the tracking position out of the
   * previous target. Returns the live position buffer, valid until the next
   * Update.
   *
   * @adapted Targetable output parameters use CarbonEngineJS's out-last calling convention.
   * @carbon
   * @param {number} deltaTime Seconds since the last update; 0 when not a number.
   * @param {vec3} source The firing position; the origin by default.
   * @returns {vec3} The live tracking position.
   */
  Update(deltaTime, source = EveTurretTarget._zero)
  {
    const dt = Number(deltaTime) || 0;
    if (this._targetable)
    {
      this.GetImpactPosition(source, this.targetPosition);
      vec3.subtract(EveTurretTarget._direction, source, this.targetPosition);
      this._targetable.GetMissPosition(this.targetPosition, source, this._positionMiss);
      vec3.add(this._positionMiss, this._positionMiss, this._randomMissPositionOffset);
      vec3.subtract(EveTurretTarget._missDirection, this._positionMiss, source);
      const distance = vec3.length(EveTurretTarget._missDirection);
      if (distance) vec3.scale(EveTurretTarget._missDirection, EveTurretTarget._missDirection, 1 / distance);
      if (this._laserMissBehaviour)
      {
        vec3.scaleAndAdd(this._positionMiss, this._positionMiss, EveTurretTarget._missDirection, 250000);
      }
      else
      {
        vec3.scaleAndAdd(this._positionMiss, this._positionMiss, EveTurretTarget._missDirection, (distance + 5000) * (1 + 0.5 * this._randomMissDistanceOffset));
      }

      if (this.behaviour === EveTurretTarget.ImpactBehaviour.DAMAGE_LOCATOR)
      {
        if (this._impactID !== -1) this._targetable.UpdateImpact(this.targetPosition, EveTurretTarget._direction, this._impactID);
        if (this._impactDelay > 0 && this._impactSize > 0)
        {
          this._impactDelay -= dt;
          if (this._impactDelay < 0)
          {
            this._impactID = this._targetable.CreateImpact(this.locator, EveTurretTarget._direction, this._impactLength, this._impactSize);
            this._impactDelay = -1;
          }
        }
      }
    }

    vec3.copy(this.position, this.targetPosition);
    if (this.positionOldInfluence > 0)
    {
      vec3.lerp(this.position, this.targetPosition, this.positionOld, this.positionOldInfluence);
      this.positionOldInfluence -= dt;
    }
    return this.position;
  }

  /**
   * The point the turrets aim at - the miss point when the last shot missed,
   * otherwise the blended target position. Copies into out when one is given,
   * otherwise returns the live buffer.
   *
   * @implemented
   * @carbon
   * @param {vec3} [out] Receives the position when given.
   * @returns {vec3} out, or the live buffer when out is not given.
   */
  GetTrackingPosition(out)
  {
    return copyOrReturn(this.GetShotMissed() ? this._positionMiss : this.position, out);
  }

  /**
   * The point the firing effect terminates at - the miss point when the last
   * shot missed, otherwise the resolved impact point. Copies into out when one
   * is given, otherwise returns the live buffer.
   *
   * @implemented
   * @carbon
   * @param {vec3} [out] Receives the position when given.
   * @returns {vec3} out, or the live buffer when out is not given.
   */
  GetTargetPosition(out)
  {
    return copyOrReturn(this.GetShotMissed() ? this._positionMiss : this.targetPosition, out);
  }

  /**
   * The index of the target's damage locator nearest source, with its world
   * position written into out; -1 when there is no target or the locator has no
   * position.
   *
   * @adapted Targetable output parameters use CarbonEngineJS's out-last calling convention.
   * @carbon
   * @param {vec3} source The position to measure from.
   * @param {vec3} out Receives the locator's world position.
   * @returns {number} The locator index, or -1.
   */
  FindClosestLocator(source, out)
  {
    if (!this._targetable) return -1;
    // Carbon EveTurretTarget.cpp:318-333.
    const locator = this._targetable.GetClosestDamageLocatorIndex(source);
    if (!this._targetable.GetDamageLocatorPosition(locator, true, out)) return -1;
    return locator;
  }

  /**
   * A locator drawn from the target's 'good' set, falling back to the closest
   * one, with its world position written into out; -1 when neither resolves.
   *
   * @adapted Targetable output parameters use CarbonEngineJS's out-last calling convention.
   * @carbon
   * @param {vec3} source The position handed to the target's locator queries.
   * @param {vec3} out Receives the locator's world position.
   * @returns {number} The locator index, or -1.
   */
  FindRandomValidLocator(source, out)
  {
    if (!this._targetable) return -1;
    // Carbon EveTurretTarget.cpp:336-353.
    let locator = this._targetable.GetGoodDamageLocatorIndex(source);
    if (this._targetable.GetDamageLocatorPosition(locator, true, out)) return locator;
    locator = this._targetable.GetClosestDamageLocatorIndex(source);
    if (this._targetable.GetDamageLocatorPosition(locator, true, out)) return locator;
    return -1;
  }

  /**
   * Sets how misses and impacts are handled: laser versus projectile miss
   * behaviour, the impact size (zero suppresses impacts entirely) and the
   * impact-position behaviour.
   *
   * @implemented
   * @carbon
   * @param {boolean} laserMiss Whether misses use laser behaviour.
   * @param {boolean} projectileMiss Whether misses use projectile behaviour.
   * @param {number} impactSize The impact size; 0 suppresses impacts.
   * @param {number} impactBehaviour An ImpactBehaviour value.
   */
  SetBehaviour(laserMiss, projectileMiss, impactSize, impactBehaviour)
  {
    this._laserMissBehaviour = !!laserMiss;
    this._projectileMissBehaviour = !!projectileMiss;
    this.SetImpactBehaviour(impactSize, impactBehaviour);
  }

  /**
   * Sets only the impact configuration, leaving miss behaviour untouched
   * (Carbon EveTurretTarget.cpp:371-375, split out for EveChildTurret).
   *
   * @implemented
   * @carbon
   * @param {number} impactSize The impact size; 0 suppresses impacts.
   * @param {number} impactBehaviour An ImpactBehaviour value, read as a 32-bit integer.
   */
  SetImpactBehaviour(impactSize, impactBehaviour)
  {
    this._impactSize = Number(impactSize);
    this.behaviour = Number(impactBehaviour) | 0;
  }

  /**
   * Takes the next queued shot result and makes it the current miss state; an
   * empty queue counts as a hit.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Whether the popped shot is a miss.
   */
  PopShotMissed()
  {
    this._lastShotMissed = this._missQueue.length ? this._missQueue.shift() : false;
    return this._lastShotMissed;
  }

  /**
   * Whether the most recently popped shot result was a miss, which is what
   * selects the miss position for tracking and targeting.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Whether the last popped shot is a miss.
   */
  GetShotMissed()
  {
    return this._lastShotMissed;
  }

  /**
   * Queues a hit/miss result for a future shot and stamps the shot time; the queue keeps at most four entries, dropping the oldest.
   * The shot time is TimeAsDouble( BeOS->GetActualTime() ), read here as Carbon reads it (EveTurretTarget.cpp:404-414).
   *
   * @implemented
   * @param {boolean} missed Whether that shot will miss.
   */
  SetShotMissed(missed)
  {
    this._missQueue.push(!!missed);
    this._lastShotTime = CcpTime.timeAsDouble(blue.os.GetActualTime());
    while (this._missQueue.length > 4) this._missQueue.shift();
  }

  /**
   * The timestamp stamped by the most recent SetShotMissed, in seconds.
   *
   * @implemented
   * @returns {number} The time of the last SetShotMissed, in seconds.
   */
  GetLastShotTime()
  {
    return this._lastShotTime;
  }

  /**
   * The number of queued shot results not yet popped.
   *
   * @implemented
   * @returns {number} The queue length.
   */
  MissQueueSize()
  {
    return this._missQueue.length;
  }

  /**
   * The maximum firing-time variance between turrets (Carbon EveTurretTarget.h:62-65).
   *
   * @implemented
   * @returns {number} EVE_TURRET_RANDOM_DELAY_MAX.
   */
  GetShotTimeVariance()
  {
    return EVE_TURRET_RANDOM_DELAY_MAX;
  }

  /**
   * The target's radius, which scales the firing effect; -1 when there is no
   * target.
   *
   * @implemented
   * @carbon
   * @returns {number} The target's radius, or -1.
   */
  GetRadius()
  {
    // Carbon EveTurretTarget.cpp:438-445.
    return this._targetable ? this._targetable.GetRadius() : -1;
  }

  /**
   * The surface the target currently presents - shield, armor or hull -
   * IMPACT_INVALID when the target does not report one.
   *
   * @implemented
   * @carbon
   * @returns {number} An ImpactConfiguration value.
   */
  GetImpactConfiguration()
  {
    // Carbon EveTurretTarget.cpp:451-458.
    return this._targetable ? this._targetable.GetImpactConfiguration() : EveTurretTarget.ImpactConfiguration.IMPACT_INVALID;
  }

  /**
   * Whether the firing effect should draw its impact end: false only when the
   * shot missed and projectile miss behaviour is set.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Whether the destination end is drawn.
   */
  ShowDestObject()
  {
    return !(this._projectileMissBehaviour && this.GetShotMissed());
  }

  /** ImpactBehaviour::Type (EveTurretTarget.h:13-22). */
  static ImpactBehaviour = { DAMAGE_LOCATOR: 0, SHIELD_ELLIPSOID: 1, CENTER: 2 };
  /** ITriTargetable::ImpactConfiguration (ITriTargetable.h:9). */
  static ImpactConfiguration = ImpactConfiguration;
  static _zero = vec3.create();
  static _direction = vec3.create();
  static _missDirection = vec3.create();
  static _worldPosition = vec3.create();
}

function copyOrReturn(value, out)
{
  return out ? vec3.copy(out, value) : value;
}

// Carbon gives this a chooser (trinity/trinity/Eve/Turret/EveTurretSet_Blue.cpp:34) but never registers it,
// so it takes no exposure.
blue.enums.Create("trinity.ImpactBehaviour", EveTurretTarget.ImpactBehaviour, {
  chooser: [
    { name: "DAMAGE_LOCATOR", value: EveTurretTarget.ImpactBehaviour.DAMAGE_LOCATOR, description: "" },
    { name: "SHIELD_ELLIPSOID", value: EveTurretTarget.ImpactBehaviour.SHIELD_ELLIPSOID, description: "" },
    { name: "CENTER", value: EveTurretTarget.ImpactBehaviour.CENTER, description: "" }
  ]
});
