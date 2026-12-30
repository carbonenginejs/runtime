
import { exposure as be } from "#be";
// Source: trinity/trinity/Eve/SpaceObject/Children/Behaviors/Inertia.h
//   trinity/trinity/Eve/SpaceObject/Children/Behaviors/Inertia.cpp
// Hand-maintained from Carbon source, promoted out of generated intake.
import { IBehavior } from "./IBehavior.js";
import { type } from "#schema";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { TelemetryZone } from "../../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../../global/statistics/trinityTelemetryCategory.js";

// Module scratch for the per-agent loop (behavior updates run sequentially).
const LAST_ACCEL_NORMALIZED = vec3.create();
const ACCEL_NORMALIZED = vec3.create();
const ROTATION_AXIS = vec3.create();
const ROTATION_QUAT = quat.create();
const NO_FORCES = [];

// Carbon ClampLength: in-place clamp of a vec3 to a maximum length.
function ClampLength(value, maxLength)
{
  const lengthSq = vec3.squaredLength(value);
  if (lengthSq > maxLength * maxLength && lengthSq > 0)
  {
    vec3.scale(value, value, maxLength / Math.sqrt(lengthSq));
  }
  return value;
}

/** A steering behaviour that smooths each agent's acceleration by rotating it toward the previous frame's direction at a limited angular speed and blending its magnitude toward the desired value. */
@be.define({
  name: "Inertia",
  // Inertia.h:22-23: the C++ base list, in Carbon's order.
  inherit: [ IBehavior ],
  // Inertia_Blue.cpp:12-21, in Carbon's order.
  interfaces: [ IBehavior ],
  members: [
    [ be.ATTR_CHOOSER, "behaviorPriority", be.READWRITE | be.PERSIST | be.NOTIFY | be.ENUM, "trinity.IBehavior.ProcessPriority" ],
    [ be.ATTR, "enabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "minInertiaWeight", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxRotationSpeed", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxAcceleration", be.READWRITE | be.PERSIST ]
  ]
})
export class Inertia extends IBehavior
{

  /**
   * m_priority (int32_t) [READWRITE, PERSIST, NOTIFY, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObject/Children/Behaviors/Inertia_Blue.cpp:16); chooser BehaviorPriorityChooser (trinity/trinity/Eve/SpaceObject/Children/Behaviors/Allign_Blue.cpp:8).
   */
  @type.int32
  @type.enum("trinity.IBehavior.ProcessPriority")
  behaviorPriority = 0;

  /** m_minInertiaWeight (float) [READWRITE, PERSIST] */
  @type.float32
  minInertiaWeight = 0.1;

  /** m_maxRotationSpeed (float) [READWRITE, PERSIST] */
  @type.float32
  maxRotationSpeed = 3.14;

  /** m_maxAcceleration (float) [READWRITE, PERSIST] */
  @type.float32
  maxAcceleration = 60;

  /** m_enabled (bool) [READWRITE, PERSIST] */
  @type.boolean
  enabled = true;

  /** Reused for Carbon's local force (Inertia.cpp:41); CalculateBehavior returns it. */
  _returnForces = [];

  /**
   * Carbon Inertia::GetProcessPriority (cpp:20-23).
   *
   * @returns {number} The behavior priority.
   * @implemented
   * @carbon
   */
  GetProcessPriority()
  {
    return this.behaviorPriority;
  }

  /**
   * Per-agent scratch record count (Carbon sizeof(InertiaData)).
   *
   * @returns {number} Always 1: one scratch record per agent.
   * @adapted Carbon returns a byte size; the JS port models scratch as one plain record per
   *   agent, so any non-zero value means 'has scratch'.
   * @carbon
   */
  GetScratchMemorySize()
  {
    return 1;
  }

  /**
   * Fresh per-agent scratch record (Carbon InertiaData placement init).
   *
   * @returns {{agentAccel: vec3, inertiaWeight: number}} A fresh scratch record.
   * @adapted Carbon initializes caller-provided raw memory; the JS port returns the fresh
   *   record instead.
   * @carbon
   */
  InitializeScratch()
  {
    return {
      agentAccel: vec3.create(),
      inertiaWeight: 0
    };
  }

  /**
   * Turns the accumulated acceleration toward last frame's direction at a
   * limited angular speed and blends its magnitude by the agent's remaining
   * headroom (Carbon CalculateBehavior, cpp:35-82).
   *
   * @adapted Carbon pushes the adjusted acceleration into the debug vector unconditionally;
   *   the JS port collects it only when group.collectForces is set to keep the per-agent loop
   *   allocation-free.
   * @param {Array} agents - DroneAgent records
   * @param {Array} scratchData - per-agent InertiaData records
   * @param {number} deltaTime
   * @param {Object} group - owning BehaviorGroup
   * @param {Object} _system - owning EveChildBehaviorSystem
   * @param {Array} _dronesInSearchRadius - unused
   * @returns {Array} debug forces when group.collectForces is on
   * @carbon
   */
  CalculateBehavior(agents, scratchData, deltaTime, group, _system, _dronesInSearchRadius)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Inertia::CalculateBehavior");
    try
    {
      if (!this.enabled)
      {
        return NO_FORCES;
      }

      const returnForces = this._returnForces;
      returnForces.length = 0;

      for (let c = 0; c < agents.length; c++)
      {
        const agent = agents[c];
        const data = scratchData[c];

        vec3.normalize(LAST_ACCEL_NORMALIZED, data.agentAccel);
        const lastAccelLength = vec3.length(data.agentAccel);
        vec3.normalize(ACCEL_NORMALIZED, agent.acceleration);
        const accelLength = vec3.length(agent.acceleration);

        if (vec3.squaredLength(LAST_ACCEL_NORMALIZED) !== 0 && this.maxRotationSpeed > 0)
        {
          vec3.cross(ROTATION_AXIS, LAST_ACCEL_NORMALIZED, ACCEL_NORMALIZED);
          vec3.normalize(ROTATION_AXIS, ROTATION_AXIS);
          if (vec3.length(ROTATION_AXIS) === 0)
          {
            vec3.set(ROTATION_AXIS, 0, 1, 0);
          }
          let angle = vec3.angle(LAST_ACCEL_NORMALIZED, ACCEL_NORMALIZED);
          const step = this.maxRotationSpeed * deltaTime;
          angle = Math.min(angle, step);
          if (angle > 0)
          {
            quat.setAxisAngle(ROTATION_QUAT, ROTATION_AXIS, angle);
            // Carbon rotates last frame's unit acceleration into the agent's
            // acceleration (TriVectorRotateQuaternion, cpp:65-67).
            vec3.applyQuaternion(agent.acceleration, LAST_ACCEL_NORMALIZED, ROTATION_QUAT);
          }

          const agentVelocityLength = vec3.length(agent.velocity);

          data.inertiaWeight = group.GetMaxVelocity() - agentVelocityLength;
          data.inertiaWeight = Math.min(Math.max(data.inertiaWeight, 0.1), group.GetMaxVelocity());

          const blended = lastAccelLength + (accelLength - lastAccelLength) * (data.inertiaWeight * deltaTime);
          vec3.normalize(agent.acceleration, agent.acceleration);
          vec3.scale(agent.acceleration, agent.acceleration, blended);
          ClampLength(agent.acceleration, this.maxAcceleration);

          if (group.collectForces)
          {
            returnForces.push(vec3.clone(agent.acceleration));
          }
        }
        vec3.copy(data.agentAccel, agent.acceleration);
      }
      return returnForces;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon Inertia::RenderDebugInfo (cpp:84-86): an empty override; Inertia
   * draws nothing and declares no GetDebugOptions, so it keeps IBehavior's.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} _renderer
   * @param {Array} _agents DroneAgent records (unused, as in Carbon).
   * @param {mat4} _parentWorldLocation
   * @carbon
   */
  RenderDebugInfo(_renderer, _agents, _parentWorldLocation)
  {
  }

}
