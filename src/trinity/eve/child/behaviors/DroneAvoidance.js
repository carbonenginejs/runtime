
import { exposure as be } from "#be";
// Source: trinity/trinity/Eve/SpaceObject/Children/Behaviors/DroneAvoidance.h
//   trinity/trinity/Eve/SpaceObject/Children/Behaviors/DroneAvoidance.cpp
// Hand-maintained from Carbon source, promoted out of generated intake.
import { IBehavior } from "./IBehavior.js";
import { type } from "#schema";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { color } from "#math/color";
import { ITr2DebugRenderer2 } from "../../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../../blue/interfaces/Tr2DebugObjectReference.js";
import { TelemetryZone } from "../../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../../global/statistics/trinityTelemetryCategory.js";

// Module scratch for the per-agent loop (behavior updates run sequentially).
const AVOIDANCE_DIRECTION = vec3.create();
const VELOCITY_NORMALIZED = vec3.create();
const FORCE_OFFSET = vec3.create();
const NO_FORCES = [];

// Debug-draw scratch (debug drawing runs sequentially).
const DEBUG_TRANSFORM = mat4.create();
const DEBUG_NEAR_COLOR = color.fromARGB(color.create(), 0xffffffff);
const DEBUG_FAR_COLOR = color.fromARGB(color.create(), 0xff1111ff);
const DEBUG_COLOR = color.create();

/** A steering behaviour that pushes each drone away from its nearby neighbours, blended with its current velocity direction, to keep agents from clustering or overlapping. */
@be.define({
  name: "DroneAvoidance",
  // DroneAvoidance.h:10-11: the C++ base list, in Carbon's order.
  inherit: [ IBehavior ],
  // DroneAvoidance_Blue.cpp:12-21, in Carbon's order.
  interfaces: [ IBehavior ],
  members: [
    [ be.ATTR_CHOOSER, "behaviorPriority", be.READWRITE | be.PERSIST | be.NOTIFY | be.ENUM, "trinity.IBehavior.ProcessPriority" ],
    [ be.ATTR, "enabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "behaviorWeight", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "visionRange", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "framesBetweenUpdates", be.READWRITE | be.PERSIST ]
  ]
})
export class DroneAvoidance extends IBehavior
{

  /**
   * m_priority (int32_t) [READWRITE, PERSIST, NOTIFY, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObject/Children/Behaviors/DroneAvoidance_Blue.cpp:16); chooser BehaviorPriorityChooser (trinity/trinity/Eve/SpaceObject/Children/Behaviors/Allign_Blue.cpp:8).
   */
  @type.int32
  @type.enum("trinity.IBehavior.ProcessPriority")
  behaviorPriority = 0;

  /** m_behaviorWeight (float) [READWRITE, PERSIST] */
  @type.float32
  behaviorWeight = 300;

  /** m_visionRange (float) [READWRITE, PERSIST] */
  @type.float32
  visionRange = 5;

  /** m_enabled (bool) [READWRITE, PERSIST] */
  @type.boolean
  enabled = true;

  /** m_framesBetweenUpdates (int32_t) [READWRITE, PERSIST] */
  @type.int32
  framesBetweenUpdates = 3;

  // Carbon m_frameCounter/m_lastPullForces runtime state.
  /** @carbon */
  _frameCounter = 0;

  /** @carbon */
  _lastPullForces = [];

  /** Reused for Carbon's local returnForces (DroneAvoidance.cpp:31); CalculateBehavior returns it. */
  _returnForces = [];

  /**
   * Carbon DroneAvoidance::GetProcessPriority (cpp:22-25).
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
   * Pushes each agent away from close neighbours, blended with its current
   * velocity direction, on refresh frames; replays the cached forces in
   * between (Carbon CalculateBehavior, cpp:27-130).
   *
   * @adapted Debug force pairs are only collected when group.collectForces is set, keeping
   *   the per-agent loop allocation-free.
   * @param {Array} agents - DroneAgent records
   * @param {Array|null} _scratchData - unused (no scratch)
   * @param {number} _deltaTime
   * @param {Object} group - owning BehaviorGroup
   * @param {Object} _system - owning EveChildBehaviorSystem
   * @param {Array} dronesInSearchRadius - per-agent neighbour lists
   * @returns {Array} debug force pairs when group.collectForces is on
   * @carbon
   */
  CalculateBehavior(agents, _scratchData, _deltaTime, group, _system, dronesInSearchRadius)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "DroneAvoidance::CalculateBehavior");
    try
    {
      if (!this.enabled)
      {
        return NO_FORCES;
      }

      const returnForces = this._returnForces;
      returnForces.length = 0;

      if (this._frameCounter === 0)
      {
        let c = 0;
        for (let i = 0; i < agents.length; i++)
        {
          const agent = agents[i];
          const pullForce = this._PullForceAt(c);

          if (dronesInSearchRadius.length <= c)
          {
            vec3.set(pullForce, 0, 0, 0);
            c++;
            continue;
          }

          if (dronesInSearchRadius.length === 0)
          {
            vec3.set(pullForce, 0, 0, 0);
            this._lastPullForces.length = c + 1;
            return returnForces;
          }

          const neighbours = dronesInSearchRadius[c];
          c++;

          if (neighbours.length === 0 || neighbours.length === 1)
          {
            vec3.set(pullForce, 0, 0, 0);
            continue;
          }

          vec3.set(AVOIDANCE_DIRECTION, 0, 0, 0);
          for (let j = 0; j < neighbours.length; j++)
          {
            const other = neighbours[j];
            if (other.id === agent.id)
            {
              continue;
            }

            AVOIDANCE_DIRECTION[0] += agent.position[0] - other.position[0];
            AVOIDANCE_DIRECTION[1] += agent.position[1] - other.position[1];
            AVOIDANCE_DIRECTION[2] += agent.position[2] - other.position[2];
          }

          if (vec3.squaredLength(AVOIDANCE_DIRECTION) === 0)
          {
            vec3.set(pullForce, 0, 0, 0);
            continue;
          }

          vec3.normalize(AVOIDANCE_DIRECTION, AVOIDANCE_DIRECTION);
          vec3.normalize(VELOCITY_NORMALIZED, agent.velocity);
          vec3.scale(pullForce, AVOIDANCE_DIRECTION, 0.5);
          vec3.scaleAndAdd(pullForce, pullForce, VELOCITY_NORMALIZED, 0.5);
          vec3.scale(pullForce, pullForce, this.behaviorWeight);

          if (vec3.squaredLength(pullForce) > 0)
          {
            vec3.add(agent.acceleration, agent.acceleration, pullForce);
          }
          else
          {
            vec3.set(pullForce, 0, 0, 0);
          }

          if (group.collectForces)
          {
            vec3.normalize(FORCE_OFFSET, pullForce);
            vec3.scale(FORCE_OFFSET, FORCE_OFFSET, group.GetBoundingSphereRadius());
            returnForces.push(vec3.add(vec3.create(), agent.position, FORCE_OFFSET));
            returnForces.push(vec3.clone(pullForce));
          }
        }
        this._lastPullForces.length = c;
      }
      else
      {
        if (this._lastPullForces.length === 0)
        {
          return returnForces;
        }

        let c = 0;
        for (let i = 0; i < agents.length; i++)
        {
          const agent = agents[i];
          if (c >= this._lastPullForces.length)
          {
            break;
          }

          const pullForce = this._lastPullForces[c];
          vec3.add(agent.acceleration, agent.acceleration, pullForce);

          if (group.collectForces && vec3.squaredLength(pullForce) > 0)
          {
            vec3.normalize(FORCE_OFFSET, pullForce);
            vec3.scale(FORCE_OFFSET, FORCE_OFFSET, group.GetBoundingSphereRadius());
            returnForces.push(vec3.add(vec3.create(), agent.position, FORCE_OFFSET));
            returnForces.push(vec3.clone(pullForce));
          }
          c++;
        }
      }

      return returnForces;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon DroneAvoidance::GetBehaviorSearchRadius (cpp:132-144).
   *
   * @returns {number} The vision range on a refresh frame, otherwise -1.
   * @implemented
   * @carbon
   */
  GetBehaviorSearchRadius()
  {
    if (this._frameCounter >= this.framesBetweenUpdates)
    {
      this._frameCounter = 0;
      return this.visionRange;
    }
    this._frameCounter++;
    return -1;
  }

  /**
   * Carbon DroneAvoidance::GetDebugOptions (cpp:146-149).
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */
  GetDebugOptions(options)
  {
    options.add("BehaviorVisionRanges");
  }

  /**
   * Carbon DroneAvoidance::RenderDebugInfo (cpp:151-163): a vision-range
   * sphere around every agent, tinted from white toward blue (ARGB 0xff1111ff) as the range
   * approaches 300.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @param {Array} agents DroneAgent records.
   * @param {mat4} parentWorldLocation Places the agents in world space.
   * @carbon
   */
  RenderDebugInfo(renderer, agents, parentWorldLocation)
  {
    if (renderer.HasOption(this, "BehaviorVisionRanges"))
    {
      if (this.visionRange <= 0)
      {
        return;
      }

      const lengthLerp = Math.min(1, Math.max(0, this.visionRange / 300));
      for (let i = 0; i < agents.length; i++)
      {
        const agent = agents[i];
        // Carbon Lerp( Color( 0xffffffff ), Color( 0xff1111ff ), lengthLerp ), componentwise.
        color.lerp(DEBUG_COLOR, DEBUG_NEAR_COLOR, DEBUG_FAR_COLOR, lengthLerp);

        // Carbon (row-vector): TranslationMatrix( agent->position ) * parentWorldLocation.
        mat4.translate(DEBUG_TRANSFORM, parentWorldLocation, agent.position);
        renderer.DrawSphere__TransformRadius(Tr2DebugObjectReference.create__Object(this), DEBUG_TRANSFORM, this.visionRange, 6, ITr2DebugRenderer2.Effect.Wireframe, Tr2DebugColor.create__Color(DEBUG_COLOR));
      }
    }
  }

  // Reuses (or grows) the cached pull-force slot for one agent index.
  /**
   * The cached pull-force vector for an agent index, created on first use.
   *
   * @param {number} index Index of the agent.
   * @returns {vec3} The agent's cached pull force.
   */
  _PullForceAt(index)
  {
    let force = this._lastPullForces[index];
    if (!force)
    {
      force = vec3.create();
      this._lastPullForces[index] = force;
    }
    return force;
  }

}
