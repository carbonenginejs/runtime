
import { exposure as be } from "#be";
// Source: trinity/trinity/Eve/SpaceObject/Children/Behaviors/InclusionVolume.h
//   trinity/trinity/Eve/SpaceObject/Children/Behaviors/InclusionVolume.cpp
import { IBehavior } from "./IBehavior.js";
import { type } from "#schema";
import { vec3 } from "#math/vec3";
import { ProcessPriority } from "./enums.js";
import { BlueList } from "#blue";
import { IEveVolume } from "../../volume/IEveVolume.js";
import { TelemetryZone } from "../../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../../global/statistics/trinityTelemetryCategory.js";

// Module scratch for the per-agent loop (behavior updates run sequentially).
const FORCE = vec3.create();
const NORMALIZED_FORCE = vec3.create();
const FORCE_OFFSET = vec3.create();
const NO_FORCES = [];

/**
 * Drone behavior that pulls agents back toward the inclusion volumes once they
 * drift into the falloff shell; agents fully inside feel no force.
 */
@be.define({
  name: "InclusionVolume",
  // InclusionVolume.h:13-14: the C++ base list, in Carbon's order.
  inherit: [ IBehavior ],
  // InclusionVolume_Blue.cpp:12-21, in Carbon's order.
  interfaces: [ IBehavior ],
  members: [
    [ be.ATTR_CHOOSER, "behaviorPriority", be.READWRITE | be.PERSIST | be.NOTIFY | be.ENUM, "trinity.IBehavior.ProcessPriority" ],
    [ be.ATTR, "enabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "inclusionVolumes", be.READ | be.PERSIST ],
    [ be.ATTR, "behaviorWeight", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "framesBetweenUpdates", be.READWRITE | be.PERSIST ]
  ]
})
export class InclusionVolume extends IBehavior
{

  /** IBehavior::ProcessPriority (IBehavior.h:18-27). */
  static ProcessPriority = ProcessPriority;

  /**
   * m_priority (int32_t) [READWRITE, PERSIST, NOTIFY, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObject/Children/Behaviors/InclusionVolume_Blue.cpp:16); chooser BehaviorPriorityChooser (trinity/trinity/Eve/SpaceObject/Children/Behaviors/Allign_Blue.cpp:8).
   */
  @type.int32
  @type.enum("trinity.IBehavior.ProcessPriority")
  behaviorPriority = 0;

  /** m_inclusionVolumes (PIEveVolumeVector) [READ, PERSIST] */
  @type.list("IEveVolume")
  inclusionVolumes = new BlueList();

  /** m_behaviorWeight (float) [READWRITE, PERSIST] */
  @type.float32
  behaviorWeight = 60;

  /** m_enabled (bool) [READWRITE, PERSIST] */
  @type.boolean
  enabled = true;

  /** m_framesBetweenUpdates (int32_t) [READWRITE, PERSIST] */
  @type.int32
  framesBetweenUpdates = 11;

  // Per-frame cache of the inclusion volume centres, prefetched so the
  // per-agent loop stays allocation-free.
  /** Each inclusion volume's bounding-sphere center, gathered once per call; Carbon reads it inside the agent loop (InclusionVolume.cpp:44). */
  _volumeCenters = [];

  /** Reused for Carbon's local returnForces (InclusionVolume.cpp:30); CalculateBehavior returns it. */
  _returnForces = [];

  /**
   * Carbon InclusionVolume::GetProcessPriority (cpp:21-24).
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
   * Pulls each agent back toward the inclusion volumes when it drifts into
   * their falloff shell; fully-inside agents feel no force (Carbon
   * CalculateBehavior, cpp:26-69).
   *
   * @adapted Carbon pushes a debug force pair for every agent unconditionally; the JS port
   *   collects them only when group.collectForces is set to keep the per-agent loop
   *   allocation-free.
   * @param {Array} agents - DroneAgent records
   * @param {Array|null} _scratchData - unused (no scratch)
   * @param {number} _deltaTime
   * @param {Object} group - owning BehaviorGroup
   * @param {Object} _system - owning EveChildBehaviorSystem
   * @param {Array} _dronesInSearchRadius - unused
   * @returns {Array} debug force pairs when group.collectForces is on
   * @carbon
   */
  CalculateBehavior(agents, _scratchData, _deltaTime, group, _system, _dronesInSearchRadius)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "InclusionVolume::CalculateBehavior");
    try
    {
      if (!this.enabled)
      {
        return NO_FORCES;
      }

      const returnForces = this._returnForces;
      returnForces.length = 0;

      const centers = this._volumeCenters;
      centers.length = 0;
      const inclusionVolumes = this.inclusionVolumes;
      for (let i = 0; i < inclusionVolumes.length; i++)
      {
        const volume = inclusionVolumes[i];
        centers.push(volume.GetBoundingSphere().center);
      }

      for (let j = 0; j < agents.length; j++)
      {
        const agent = agents[j];
        vec3.set(FORCE, 0, 0, 0);
        vec3.set(NORMALIZED_FORCE, 0, 0, 0);

        for (let i = 0; i < this.inclusionVolumes.length; i++)
        {
          const status = Number(this.inclusionVolumes[i].GetIntensity(agent.position));

          if (status === 1)
          {
            vec3.set(FORCE, 0, 0, 0);
            vec3.set(NORMALIZED_FORCE, 0, 0, 0);
            break;
          }
          else if (status > 0 && centers[i])
          {
            vec3.subtract(NORMALIZED_FORCE, centers[i], agent.position);
            vec3.normalize(NORMALIZED_FORCE, NORMALIZED_FORCE);
            vec3.scale(FORCE, NORMALIZED_FORCE, this.behaviorWeight);
          }
        }

        vec3.add(agent.acceleration, agent.acceleration, FORCE);

        if (group.collectForces)
        {
          vec3.scale(FORCE_OFFSET, NORMALIZED_FORCE, group.GetBoundingSphereRadius());
          returnForces.push(vec3.add(vec3.create(), agent.position, FORCE_OFFSET));
          returnForces.push(vec3.clone(FORCE));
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
   * Carbon InclusionVolume::GetDebugOptions (cpp:71-74).
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */
  GetDebugOptions(options)
  {
    options.add("InclusionVolumes");
  }

  /**
   * Carbon InclusionVolume::RenderDebugInfo (cpp:76-85): delegates inclusion-volume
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
    if (renderer.HasOption(this, "InclusionVolumes"))
    {
      const inclusionVolumes = this.inclusionVolumes;
      for (let i = 0; i < inclusionVolumes.length; i++)
      {
        const volume = inclusionVolumes[i];
        volume.RenderDebugInfo(renderer, parentWorldLocation);
      }
    }
  }

}
