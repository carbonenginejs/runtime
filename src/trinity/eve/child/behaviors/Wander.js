
import { exposure as be } from "#be";
// Source: trinity/trinity/Eve/SpaceObject/Children/Behaviors/Wander.h
//   trinity/trinity/Eve/SpaceObject/Children/Behaviors/Wander.cpp
import { IBehavior } from "./IBehavior.js";
import { type } from "#schema";
import { vec3 } from "#math/vec3";
import { perlin1DCarbon } from "#math/noise";
import { ProcessPriority } from "./enums.js";
import { TelemetryZone } from "../../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../../global/statistics/trinityTelemetryCategory.js";

// Module scratch for the per-agent loop (behavior updates run sequentially).
const FORCE = vec3.create();
const FORCE_OFFSET = vec3.create();
const NO_FORCES = [];

/**
 * Drone behavior that adds a per-agent Perlin-noise wander force seeded from the
 * agent's lifetime and id, so each drone drifts on its own path.
 */
@be.define({
  name: "Wander",
  // Wander.h:9-10: the C++ base list, in Carbon's order.
  inherit: [ IBehavior ],
  // Wander_Blue.cpp:12-23, in Carbon's order.
  interfaces: [ IBehavior ],
  members: [
    [ be.ATTR_CHOOSER, "behaviorPriority", be.READWRITE | be.PERSIST | be.NOTIFY | be.ENUM, "trinity.IBehavior.ProcessPriority" ],
    [ be.ATTR, "enabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "weightWander", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rand1", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rand2", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rand3", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "freq", be.READWRITE | be.PERSIST ]
  ]
})
export class Wander extends IBehavior
{

  /** IBehavior::ProcessPriority (IBehavior.h:18-27). */
  static ProcessPriority = ProcessPriority;

  /**
   * m_priority (int32_t) [READWRITE, PERSIST, NOTIFY, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObject/Children/Behaviors/Wander_Blue.cpp:16); chooser BehaviorPriorityChooser (trinity/trinity/Eve/SpaceObject/Children/Behaviors/Allign_Blue.cpp:8).
   */
  @type.int32
  @type.enum("trinity.IBehavior.ProcessPriority")
  behaviorPriority = 0;

  /** rand1 (float) [READWRITE, PERSIST] */
  @type.float32
  rand1 = 0.2;

  /** rand2 (float) [READWRITE, PERSIST] */
  @type.float32
  rand2 = 0.8;

  /** rand3 (float) [READWRITE, PERSIST] */
  @type.float32
  rand3 = 1.2;

  /** m_freq (float) [READWRITE, PERSIST] */
  @type.float32
  freq = 2;

  /** m_weightWander (float) [READWRITE, PERSIST] */
  @type.float32
  weightWander = 240;

  /** m_enabled (bool) [READWRITE, PERSIST] */
  @type.boolean
  enabled = true;

  /** Reused for Carbon's local forceVectors (Wander.cpp:32); CalculateBehavior returns it. */
  _returnForces = [];

  /**
   * Carbon Wander::GetProcessPriority (cpp:23-26).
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
   * Adds a per-agent Perlin wander force seeded from lifetime + id (Carbon
   * CalculateBehavior, cpp:28-52; PerlinNoise1D maps to perlin1DCarbon).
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
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Wander::CalculateBehavior");
    try
    {
      if (!this.enabled)
      {
        return NO_FORCES;
      }

      const returnForces = this._returnForces;
      returnForces.length = 0;

      for (let i = 0; i < agents.length; i++)
      {
        const agent = agents[i];
        const seed = agent.lifetime + agent.id;

        vec3.set(
          FORCE,
          perlin1DCarbon(seed * this.rand1 * this.freq, 2, 1, 1),
          perlin1DCarbon(seed * this.rand2 * this.freq, 2, 1, 1),
          perlin1DCarbon(seed * this.rand3 * this.freq, 2, 1, 1)
        );

        if (group.collectForces)
        {
          vec3.normalize(FORCE_OFFSET, FORCE);
          vec3.scale(FORCE_OFFSET, FORCE_OFFSET, group.GetBoundingSphereRadius());
          returnForces.push(vec3.add(vec3.create(), agent.position, FORCE_OFFSET));
        }

        vec3.scale(FORCE, FORCE, this.weightWander);

        if (group.collectForces)
        {
          returnForces.push(vec3.clone(FORCE));
        }

        vec3.add(agent.acceleration, agent.acceleration, FORCE);
      }
      return returnForces;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

}
