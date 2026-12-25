import { BeClasses } from "#exposure/registry";

import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
// Source: trinity/trinity/Eve/SpaceObject/Children/Behaviors/SpawnDrones.h
//   trinity/trinity/Eve/SpaceObject/Children/Behaviors/SpawnDrones.cpp
// Hand-maintained from Carbon source, promoted out of generated intake.
import { IBehavior } from "./IBehavior.js";
import { meta, type } from "#schema";
import { ProcessLifetime } from "./lifecycle/ProcessLifetime.js";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { TelemetryZone } from "../../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../../global/statistics/trinityTelemetryCategory.js";

const NO_FORCES = [];

/** A steering behaviour that populates and repopulates a drone group's agents, either regenerating a jittered spawn grid or spawning agents by count on a schedule or one-shot trigger. */
@be.define({
  name: "SpawnDrones",
  // SpawnDrones.h:9-10: the C++ base list, in Carbon's order.
  inherit: [ IBehavior ],
  interfaces: [ IBehavior ],
  members: [
    [ be.ATTR, "enabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "addByCount", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "spawnPosition", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "seconds", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "count", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "time", be.READ | be.PERSIST ],
    [ be.ATTR, "addOnGrid", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "regenerateDrones", be.READWRITE ],
    [ be.ATTR, "gridInfo", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "gridSpacing", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "gridFullnessFactor", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.METHOD, "gridToggleReset", be.WRAP, "GridToggleReset" ]
  ]
})
export class SpawnDrones extends IBehavior
{

  /** m_gridSpacing (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  @meta.ui({
    group: "Grid"
  })
  gridSpacing = vec3.create();

  /** m_gridFullnessFactor (float) [READWRITE, PERSIST, NOTIFY] */


  @type.float32
  @meta.ui({
    group: "Grid"
  })
  gridFullnessFactor = 1;

  /** m_regenerateDrones (bool) [READWRITE] */
  @type.boolean
  @meta.ui({
    group: "Grid"
  })
  regenerateDrones = true;

  /** m_count (int) [READWRITE, PERSIST] */
  @type.int32
  count = 1;

  /** m_seconds (float) [READWRITE, PERSIST] */
  @type.float32
  seconds = -1;

  /** m_addOnGrid (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Grid"
  })
  addOnGrid = false;

  /** m_addByCount (bool) [READWRITE, PERSIST] */
  @type.boolean
  addByCount = false;

  /** m_enabled (bool) [READWRITE, PERSIST] */
  @type.boolean
  enabled = true;

  /** m_time (float) [READ, PERSIST] */
  @type.float32
  time = 0;

  /** m_spawnPosition (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  spawnPosition = vec3.create();

  /** m_gridInfo (Vector4) [READWRITE, PERSIST, NOTIFY] */


  @type.vec4
  @meta.ui({
    group: "Grid"
  })
  gridInfo = vec4.fromValues(1, 1, 1, 10);

  /**
   * Regenerates the group as a jittered grid of agents around the group's
   * spawn position (Carbon UpdateGrid, cpp:26-85). Grid spawn points are
   * allocated here - a regeneration event, not the per-frame path.
   *
   * Random draws delegate to the matching generator in global/math/random.js.
   *
   * @implemented
   * @param {Object} group - owning BehaviorGroup
   * @carbon
   */
  UpdateGrid(group)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "SpawnDrones::UpdateGrid");
    // for behaviors to work we always have to add one decoy drone; delete it
    // so it doesn't mess up the cube
    for (let i = 0; i < group.GetCount(); i++)
    {
      group.SetCount(0);
    }

    const startPos = vec3.clone(group.spawnPosition);
    const position = vec3.clone(startPos);
    const xCount = Math.trunc(this.gridInfo[0]);
    const yCount = Math.trunc(this.gridInfo[1]);
    const zCount = Math.trunc(this.gridInfo[2]);

    const distBetween = vec3.fromValues(this.gridInfo[3], this.gridInfo[3], this.gridInfo[3]);
    if (vec3.squaredLength(this.gridSpacing) !== 0)
    {
      vec3.copy(distBetween, this.gridSpacing);
    }
    let fullnessFactor = this.gridFullnessFactor;

    const spawnPoints = [];

    for (let i = 0; i < zCount; i++)
    {
      for (let j = 0; j < yCount; j++)
      {
        for (let k = 0; k < xCount; k++)
        {
          // sometimes we may want to randomize the fullness
          if (this.gridFullnessFactor === -1)
          {
            fullnessFactor = carbonRandom.triRand();
          }
          // the higher the gridRandomFactor the more full the grid should be
          if (carbonRandom.triRand() <= fullnessFactor)
          {
            spawnPoints.push(vec3.clone(position));
          }

          position[0] += distBetween[0];
        }
        position[1] += distBetween[1];
        position[0] = startPos[0];
      }
      position[2] += distBetween[2];
      position[1] = startPos[1];
    }

    if (spawnPoints.length !== 0)
    {
      group.AddAgents(spawnPoints);
    }
    this.regenerateDrones = false;
    // reset the spawn position to zero because otherwise it will offset
    // every group on the next spawn
    vec3.set(group.spawnPosition, 0, 0, 0);
    TelemetryZone.end(zone);
  }

  /**
   * Spawn scheduling: one-shot grid spawns, one-shot count spawns, and timed
   * respawns at ProcessLifetime entrance points (Carbon CalculateBehavior,
   * cpp:87-146). The concrete ProcessLifetime cast at cpp:121-133 gates
   * the required entrance-point call; a similarly named behavior is skipped.
   *
   * Random draws delegate to the matching generator in global/math/random.js.
   * scheduling is ported verbatim.
   *
   * @implemented
   * @param {Array} _agents - DroneAgent records (unused)
   * @param {Array|null} _scratchData - unused (no scratch)
   * @param {number} deltaTime
   * @param {Object} group - owning BehaviorGroup
   * @param {Object} _system - owning EveChildBehaviorSystem
   * @param {Array} _dronesInSearchRadius - unused
   * @returns {Array} empty (as Carbon)
   * @carbon
   */
  CalculateBehavior(_agents, _scratchData, deltaTime, group, _system, _dronesInSearchRadius)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "SpawnDrones::CalculateBehavior");
    try
    {
      if (!this.enabled)
      {
        return NO_FORCES;
      }

      if (this.addOnGrid && this.regenerateDrones)
      {
        this.UpdateGrid(group);
        return NO_FORCES;
      }

      // If m_addByCount is toggled on the behavior adds agents by count
      if (this.addByCount === true)
      {
        group.AddAgents(this._MakeSpawnPoints(group.spawnPosition));
        this.addByCount = false;
      }

      if (this.seconds <= 0)
      {
        return NO_FORCES;
      }

      this.time += deltaTime;

      if (this.time > this.seconds && this.seconds >= 0)
      {
        const behavior = BeClasses.DynamicCast(group.GetBehaviorByName("ProcessLifetime"), ProcessLifetime);
        if (behavior)
        {
          const spawnPoints = behavior.GetEntrancePoints();
          if (spawnPoints.length !== 0)
          {
            const randomNbr = (carbonRandom.crtRand() % spawnPoints.length);
            vec3.copy(this.spawnPosition, spawnPoints[randomNbr]);
          }
        }

        vec3.copy(group.spawnPosition, this.spawnPosition);

        group.AddAgents(this._MakeSpawnPoints(group.spawnPosition));

        this.time = 0;
      }

      return NO_FORCES;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon's GridToggleReset, exposed as "gridToggleReset" (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  @meta.ui({
    icon: "far-bomb",
    placement: "TOOLBAR"
  })
  GridToggleReset()
  {
    this.regenerateDrones = true;
  }

  // Carbon's spawnPoints.resize(m_count, value) equivalent: m_count copies of
  // the spawn position (spawn-event allocation, not the per-frame path).
  /**
   * Builds an array of cloned copies of one spawn position, ready to be added as new agents.
   *
   * @param {vec3} position The spawn position to copy.
   * @returns {Array<vec3>} count copies of the position.
   */
  _MakeSpawnPoints(position)
  {
    const spawnPoints = [];
    for (let i = 0; i < this.count; i++)
    {
      spawnPoints.push(vec3.clone(position));
    }
    return spawnPoints;
  }

}
