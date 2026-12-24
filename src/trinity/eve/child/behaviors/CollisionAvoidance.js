
import { exposure as be } from "#be";
// Source: trinity/trinity/Eve/SpaceObject/Children/Behaviors/CollisionAvoidance.h
//   trinity/trinity/Eve/SpaceObject/Children/Behaviors/CollisionAvoidance.cpp
import { IBehavior } from "./IBehavior.js";
import { type } from "#schema";
import { vec3 } from "#math/vec3";
import { ProcessPriority } from "./enums.js";
import { BlueList } from "#blue";
import { IEveVolume } from "../../volume/IEveVolume.js";
import { TelemetryZone } from "../../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../../global/statistics/trinityTelemetryCategory.js";

// Module scratch for the per-agent loop (behavior updates run sequentially).
const FROM_TARGET = vec3.create();
const NO_FORCES = [];

/**
 * Drone behavior that pushes agents away from the centre of every exclusion
 * volume they intersect, weighted by the volume's intensity at the agent.
 */
@be.define({
  name: "CollisionAvoidance",
  // CollisionAvoidance.h:12-13: the C++ base list, in Carbon's order.
  inherit: [ IBehavior ],
  // CollisionAvoidance_Blue.cpp:12-19, in Carbon's order.
  interfaces: [ IBehavior ],
  members: [
    [ be.ATTR_CHOOSER, "behaviorPriority", be.READWRITE | be.PERSIST | be.NOTIFY | be.ENUM, "trinity.IBehavior.ProcessPriority" ],
    [ be.ATTR, "enabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "exclusionVolumes", be.READ | be.PERSIST ],
    [ be.ATTR, "avoidanceScalar", be.READWRITE | be.PERSIST ]
  ]
})
export class CollisionAvoidance extends IBehavior
{

  /** IBehavior::ProcessPriority (IBehavior.h:18-27). */
  static ProcessPriority = ProcessPriority;

  /**
   * m_priority (int32_t) [READWRITE, PERSIST, NOTIFY, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObject/Children/Behaviors/CollisionAvoidance_Blue.cpp:16); chooser BehaviorPriorityChooser (trinity/trinity/Eve/SpaceObject/Children/Behaviors/Allign_Blue.cpp:8).
   */
  @type.int32
  @type.enum("trinity.IBehavior.ProcessPriority")
  behaviorPriority = 0;

  /** m_exclusionVolumes (PIEveVolumeVector) [READ, PERSIST] */
  @type.list("IEveVolume")
  exclusionVolumes = new BlueList();

  /** m_collisionAvoidanceScalar (float) [READWRITE, PERSIST] */
  @type.float32
  avoidanceScalar = 12;

  /** m_enabled (bool) [READWRITE, PERSIST] */
  @type.boolean
  enabled = true;

  // Per-frame cache of the exclusion volume centres, prefetched so the
  // per-agent loop stays allocation-free.
  /** Each exclusion volume's bounding-sphere center, gathered once per call; Carbon reads it inside the agent loop (CollisionAvoidance.cpp:41). */
  _volumeCenters = [];

  /**
   * Carbon CollisionAvoidance::GetProcessPriority (cpp:18-21).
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
   * Pushes each agent out of every exclusion volume it intersects,
   * intensity-weighted away from the volume centre (Carbon CalculateBehavior,
   * cpp:23-49). Carbon returns an always-empty force vector here.
   *
   * @implemented
   * @param {Array} agents - DroneAgent records
   * @param {Array|null} _scratchData - unused (no scratch)
   * @param {number} _deltaTime
   * @param {Object} _group - owning BehaviorGroup
   * @param {Object} _system - owning EveChildBehaviorSystem
   * @param {Array} _dronesInSearchRadius - unused
   * @returns {Array} empty (as Carbon)
   * @carbon
   */
  CalculateBehavior(agents, _scratchData, _deltaTime, _group, _system, _dronesInSearchRadius)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "CollisionAvoidance::CalculateBehavior");
    try
    {
      if (!this.enabled)
      {
        return NO_FORCES;
      }

      const centers = this._volumeCenters;
      centers.length = 0;
      const exclusionVolumes = this.exclusionVolumes;
      for (let i = 0; i < exclusionVolumes.length; i++)
      {
        const volume = exclusionVolumes[i];
        centers.push(volume.GetBoundingSphere().center);
      }

      for (let j = 0; j < agents.length; j++)
      {
        const agent = agents[j];
        for (let i = 0; i < this.exclusionVolumes.length; i++)
        {
          const intensity = Number(this.exclusionVolumes[i].GetIntensity(agent.position));
          // we only want to continue if we are inside the outer radius
          if (intensity > 0 && centers[i])
          {
            // get the direction AWAY from the center of the exclusion volume
            vec3.subtract(FROM_TARGET, agent.position, centers[i]);
            vec3.scaleAndAdd(agent.acceleration, agent.acceleration, FROM_TARGET, intensity * this.avoidanceScalar);
          }
        }
      }
      return NO_FORCES;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon CollisionAvoidance::GetDebugOptions (cpp:51-54).
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */
  GetDebugOptions(options)
  {
    options.add("ExclusionVolumes");
  }

  /**
   * Carbon CollisionAvoidance::RenderDebugInfo (cpp:56-65): delegates exclusion-volume
   * debug geometry when its option is enabled.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @param {Array} _agents DroneAgent records (unused, as in Carbon).
   * @param {mat4} parentWorldLocation
   * @carbon
   */
  RenderDebugInfo(renderer, _agents, parentWorldLocation)
  {
    if (renderer.HasOption(this, "ExclusionVolumes"))
    {
      const exclusionVolumes = this.exclusionVolumes;
      for (let i = 0; i < exclusionVolumes.length; i++)
      {
        const volume = exclusionVolumes[i];
        volume.RenderDebugInfo(renderer, parentWorldLocation);
      }
    }
  }

}
