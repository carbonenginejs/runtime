import { BeClasses } from "#exposure/registry";
import { BlueList, IListNotify } from "#blue";

import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
// Source: trinity/trinity/Eve/SpaceObject/Children/Behaviors/ProcessLifetime.h
import { INotify } from "#exposure/interfaces/INotify";
import { IInitialize } from "#exposure/interfaces/IInitialize";
//   trinity/trinity/Eve/SpaceObject/Children/Behaviors/ProcessLifetime.cpp
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { IBehavior } from "../IBehavior.js";
import { type } from "#schema";
import { SplineTunnelGroup } from "../tunnels/SplineTunnelGroup.js";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { BLUELISTEVENT } from "#consts/blue";
import { ProcessLifetimeData } from "./ProcessLifetimeData.js";
import { TelemetryZone } from "../../../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../../../global/statistics/trinityTelemetryCategory.js";
import { ProcessPriority, TunnelGroupType } from "../enums.js";

// Module scratch for the per-agent loop (behavior updates run sequentially).
const Z_AXIS = vec3.fromValues(0, 0, 1);
const TARGET_VECTOR = vec3.create();
const VECTOR_BETWEEN = vec3.create();
const VECTOR_PROJ = vec3.create();
const OFFSET = vec3.create();
const DESIRED_NORMALIZED = vec3.create();
const TARGET_NORMALIZED = vec3.create();
const BLEND_VECTOR = vec3.create();
const PULL_FORCE = vec3.create();
const FORCE_OFFSET = vec3.create();
const SPAWN_POSITION = vec3.create();

/** ProcessLifetime (eve/child/behaviors) - generated from schema shapeHash 1fd3ebfa.... */
@be.define({
  name: "ProcessLifetime",
  // ProcessLifetime.h:32-36: the C++ base list, in Carbon's order.
  inherit: [ IBehavior, IListNotify, INotify, IInitialize ],
  // ProcessLifetime_Blue.cpp:21-36, in Carbon's order.
  interfaces: [ IBehavior, INotify, IInitialize ],
  members: [
    [ be.ATTR_CHOOSER, "behaviorPriority", be.READWRITE | be.PERSIST | be.NOTIFY | be.ENUM, "trinity.IBehavior.ProcessPriority" ],
    [ be.ATTR, "exit", be.READWRITE ],
    [ be.ATTR, "firstAgentLifetime", be.READ ],
    [ be.ATTR, "behaviorWeight", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "returningAge", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "wanderAmount", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "respawnAgentsOnDeath", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "splineTunnels", be.READ | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "firstSpawnAtRandomPlaces", be.READWRITE | be.PERSIST | be.NOTIFY ]
  ]
})
export class ProcessLifetime extends IBehavior
{
  /** IBehavior::ProcessPriority (IBehavior.h:18-27). */
  static ProcessPriority = ProcessPriority;

  /**
   * m_priority (int32_t) [READWRITE, PERSIST, NOTIFY, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObject/Children/Behaviors/ProcessLifetime_Blue.cpp:27); chooser BehaviorPriorityChooser (trinity/trinity/Eve/SpaceObject/Children/Behaviors/Allign_Blue.cpp:8).
   */
  @type.int32
  @type.enum("trinity.IBehavior.ProcessPriority")
  behaviorPriority = 0;

  /** m_splineTunnels (PSplineTunnelGroupVector) [READ, PERSIST, NOTIFY] */


  @type.list("SplineTunnelGroup")
  splineTunnels = new BlueList();

  /** m_respawnAgentsOnDeath (bool) [READWRITE, PERSIST] */
  @type.boolean
  respawnAgentsOnDeath = true;

  /** m_firstAgentLifetime (float) [READ] */
  @type.float32
  firstAgentLifetime = 0;

  /** m_returningAge (float) [READWRITE, PERSIST] */
  @type.float32
  returningAge = -1;

  /** m_wanderAmount (float) [READWRITE, PERSIST, NOTIFY] */


  @type.float32
  wanderAmount = 0.3;

  /** m_firstSpawnAtRandomPlaces (bool) [READWRITE, PERSIST, NOTIFY] */


  @type.boolean
  firstSpawnAtRandomPlaces = true;

  /** m_behaviorWeight (float) [READWRITE, PERSIST] */
  @type.float32
  behaviorWeight = 900;

  /** m_exit (bool) [READWRITE] */
  @type.boolean
  exit = false;

  // Flattened tunnel pointers: system tunnels first, then local group
  // tunnels (Carbon m_privateTunnels).
  /** @carbon */
  _privateTunnels = [];

  // Carbon m_shouldReassignTunnelIDs/m_intialSpawn/m_desiredVector state.
  /** @carbon */
  _shouldReassignTunnelIDs = true;

  /** @carbon */
  _intialSpawn = false;

  /** @carbon */
  _desiredVector = vec3.create();

  /** Reused for Carbon's local forceVectors (ProcessLifetime.cpp:107); CalculateBehavior returns it. */
  _returnForces = [];

  /** Reused for Carbon's local dronesThatDie (ProcessLifetime.cpp:106). */
  _dronesThatDie = [];

  /**
   * Carbon ProcessLifetime constructor (cpp:20).
   *
   * @implemented
   */
  constructor()
  {
    super();
    this.splineTunnels.SetNotify(this);
  }

  /**
   * Carbon ProcessLifetime::Initialize (cpp:33-38).
   *
   * @returns {boolean} Always true.
   * @implemented
   * @carbon
   */
  Initialize()
  {
    this._intialSpawn = this.firstSpawnAtRandomPlaces;
    return true;
  }

  /**
   * Carbon ProcessLifetime::OnListModified (ProcessLifetime.cpp:40-72): an inserted, removed or loaded spline tunnel
   * group is handed the callback that rebuilds this behavior's tunnel registry, then the registry is rebuilt on every
   * event. LOADFINISHED carries no value, so a loaded group gets no callback, as in Carbon.
   *
   * Carbon quirk, reproduced (ProcessLifetime.cpp:53-58): the REMOVED group is handed the callback again, so a group
   * taken out of the list keeps rebuilding this behavior's tunnel registry.
   *
   * @param {number} event BLUELISTEVENT bits describing the change.
   * @param {number} [_key] List key of the change; unused.
   * @param {number} [_key2] Second list key of the change; unused.
   * @param {*} [value] The inserted or removed tunnel group.
   * @param {BlueList|null} [list] The list that changed; only splineTunnels is handled.
   * @implemented
   * @carbon
   */
  OnListModified(event, _key = 0, _key2 = 0, value = null, list = null)
  {
    if (list !== this.splineTunnels) return;

    const kind = event & BLUELISTEVENT.BELIST_EVENTMASK;
    if (kind === BLUELISTEVENT.BELIST_INSERTED || kind === BLUELISTEVENT.BELIST_REMOVED || kind === BLUELISTEVENT.BELIST_LOADFINISHED)
    {
      const handler = BeClasses.DynamicCast(value, SplineTunnelGroup);
      if (handler)
      {
        handler.SetSystemTunnelFunctionReferenceAndColor(() => this.UpdateTunnelRegistry(), 0xff5555aa);
      }
    }

    this.UpdateTunnelRegistry();
  }

  /**
   * Carbon ProcessLifetime::OnModified (cpp:27-31).
   *
   * @param {*} [_value] The changed member; unused, any change rebuilds the tunnel registry.
   * @returns {boolean} Always true.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(_value = null)
  {
    this.UpdateTunnelRegistry();
    return true;
  }

  /**
   * Carbon ProcessLifetime::GetProcessPriority (cpp:74-77).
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
   * Carbon ProcessLifetime::GetBehaviorName (cpp:79-82).
   *
   * @implemented
   * @carbon
   */
  GetBehaviorName()
  {
    return "ProcessLifetime";
  }

  /**
   * Per-agent scratch record count (Carbon sizeof(ProcessLifetimeData)).
   *
   * @returns {number} Always 1: one scratch record per agent.
   * @adapted Carbon returns a byte size; scratch here is one record per agent, so any non-zero value means it has one.
   * @carbon
   */
  GetScratchMemorySize()
  {
    return 1;
  }

  /**
   * Fresh per-agent scratch record (Carbon ProcessLifetimeData placement init).
   *
   * @returns {ProcessLifetimeData} A fresh scratch record.
   * @adapted Carbon initializes caller-provided raw memory; here the fresh record is returned.
   * @carbon
   */
  InitializeScratch()
  {
    return new ProcessLifetimeData();
  }

  /**
   * Carbon IBehavior::UpdateState override (h:59-62).
   *
   * @param {boolean} state Whether the agents exit.
   * @implemented
   * @carbon
   */
  UpdateState(state)
  {
    this.exit = !!state;
  }

  /**
   * The drone lifecycle state machine: spawns each agent at an entrance
   * tunnel, flies it through its assigned entry tunnel, and - once m_exit or
   * m_returningAge triggers - assigns the closest exit tunnel, flies it out,
   * removes it, and optionally respawns it (Carbon CalculateBehavior,
   * cpp:94-213).
   *
   * Random draws delegate to the matching generator in global/math/random.js.
   * Every pulled drone pushes its debug force pair, whatever group.collectForces
   * holds (cpp:186-190).
   *
   * @adapted
   * @param {Array} agents - DroneAgent records
   * @param {Array} scratchData - per-agent ProcessLifetimeData records
   * @param {number} deltaTime
   * @param {Object} group - owning BehaviorGroup
   * @param {Object} system - owning EveChildBehaviorSystem
   * @param {Array} _dronesInSearchRadius - unused
   * @returns {Array} the debug force pairs
   * @carbon
   */
  CalculateBehavior(agents, scratchData, deltaTime, group, system, _dronesInSearchRadius)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "ProcessLifetime::CalculateBehavior");
    if (this._shouldReassignTunnelIDs)
    {
      this._ReassignTunnelIDsAndAddSystemTunnels(system);
    }

    const forceVectors = this._returnForces;
    forceVectors.length = 0;
    const dronesThatDie = this._dronesThatDie;
    dronesThatDie.length = 0;

    for (let index = 0; index < agents.length; index++)
    {
      const drone = agents[index];
      const data = scratchData[index];

      if (drone.lifetime <= deltaTime && !this._intialSpawn)
      {
        this._FindASpawnPoint(drone, data, group);
      }

      // find an initial spawn position
      if (!data.hasSpawned && this._intialSpawn)
      {
        vec3.copy(SPAWN_POSITION, group.spawnPosition);
        const systemTunnels = system.GetSplineTunnels();
        if (this._FindInitialSpawnPoint(drone, data, SPAWN_POSITION, systemTunnels))
        {
          vec3.copy(group.spawnPosition, SPAWN_POSITION);
        }
        data.hasSpawned = true;
      }

      vec3.set(this._desiredVector, 0, 0, 0);

      if (!data.hasUsedEntryTunnel)
      {
        if (data.assignedLifeTimeTunnel === -1)
        {
          data.hasUsedEntryTunnel = true;
        }
        // Bug (ProcessLifetime.cpp:136; Carbon known defect CE-440): `size() < index` leaves out index == size, which
        // the next branch does not take either, so that drone never takes or skips its entry tunnel. Both tests
        // compare the int index with size_t, as unsigned.
        else if (this._privateTunnels.length < data.assignedLifeTimeTunnel >>> 0)
        {
          data.hasUsedEntryTunnel = true;
        }
        else if (this._privateTunnels.length > 0)
        {
          if (data.assignedLifeTimeTunnel >>> 0 < this._privateTunnels.length &&
            this._ProcessTunnel(drone, this._privateTunnels[data.assignedLifeTimeTunnel], data, group.GetBoundingSphereRadius()))
          {
            data.tunnelPoint = 0;
            data.hasUsedEntryTunnel = true;
            data.assignedLifeTimeTunnel = -1;
          }
        }
      }

      if (this.exit || (this.returningAge !== -1 && drone.lifetime > this.returningAge))
      {
        // If the drone has exited then remove it
        if (data.hasUsedExitTunnel)
        {
          dronesThatDie.push(index);
        }
        else if (data.assignedLifeTimeTunnel === -1)
        {
          this._FindAndAssignAnExitTunnel(drone, data);
        }
        else if (this._privateTunnels.length > 0 &&
          data.assignedLifeTimeTunnel < this._privateTunnels.length &&
          this._ProcessTunnel(drone, this._privateTunnels[data.assignedLifeTimeTunnel], data, group.GetBoundingSphereRadius()))
        {
          data.hasUsedExitTunnel = true;
          dronesThatDie.push(index);
        }
      }

      if (vec3.squaredLength(this._desiredVector) === 0)
      {
        continue;
      }

      vec3.normalize(PULL_FORCE, this._desiredVector);
      vec3.scale(FORCE_OFFSET, PULL_FORCE, group.GetBoundingSphereRadius());
      forceVectors.push(vec3.add(vec3.create(), drone.position, FORCE_OFFSET));
      vec3.scale(PULL_FORCE, PULL_FORCE, this.behaviorWeight);
      forceVectors.push(vec3.clone(PULL_FORCE));

      vec3.add(drone.acceleration, drone.acceleration, PULL_FORCE);
    }

    this._intialSpawn = false;

    for (let i = dronesThatDie.length - 1; i >= 0; i--)
    {
      group.RemoveSpecificAgent(dronesThatDie[i]);
      if (this.respawnAgentsOnDeath)
      {
        group.AddAgent();
      }
    }

    // debug
    if (agents.length !== 0)
    {
      this.firstAgentLifetime = agents[0].lifetime;
    }

    TelemetryZone.end(zone);
    return forceVectors;
  }

  /**
   * Rebuilds the local tunnel list from this behavior's own spline tunnel
   * groups and flags the ID reassignment (Carbon UpdateTunnelRegistry,
   * cpp:446-462).
   *
   * @implemented
   * @carbon
   */
  UpdateTunnelRegistry()
  {
    this._privateTunnels.length = 0;
    const splineTunnels = this.splineTunnels;
    for (let i = 0; i < splineTunnels.length; i++)
    {
      const tunnelGroup = splineTunnels[i];
      const tunnels = tunnelGroup.GetTunnels();
      for (let j = 0; j < tunnels.length; j++)
      {
        const tunnel = tunnels[j];
        this._privateTunnels.push(tunnel);
      }
    }
    this._shouldReassignTunnelIDs = true;
  }

  /**
   * Carbon ProcessLifetime::GetDebugOptions (cpp:496-499).
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */
  GetDebugOptions(options)
  {
    options.add("SplineTunnels");
  }

  /**
   * Carbon ProcessLifetime::RenderDebugInfo (cpp:501-510): delegates every
   * spline tunnel's debug geometry when its option is enabled.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @param {Array} _agents DroneAgent records (unused, as in Carbon).
   * @param {mat4} parentWorldLocation
   * @carbon
   */
  RenderDebugInfo(renderer, _agents, parentWorldLocation)
  {
    if (renderer.HasOption(this, "SplineTunnels"))
    {
      const splineTunnels = this.splineTunnels;
      for (let i = 0; i < splineTunnels.length; i++)
      {
        const tunnel = splineTunnels[i];
        tunnel.RenderDebugInfo(renderer, parentWorldLocation);
      }
    }
  }

  /**
   * First positions of every entrance tunnel; used by SpawnDrones to pick
   * timed spawn points (Carbon GetEntrancePoints, cpp:428-444).
   *
   * @returns {Array<vec3>} Copies of the first spline point of every entrance tunnel.
   * @implemented
   * @carbon
   */
  GetEntrancePoints()
  {
    const entrancePoints = [];
    const privateTunnels = this._privateTunnels;
    for (let i = 0; i < privateTunnels.length; i++)
    {
      const tunnel = privateTunnels[i];
      if (tunnel.tunnelGroupType === TunnelGroupType.ENTRANCE_TUNNELS)
      {
        if (tunnel.splinePoints.length !== 0)
        {
          entrancePoints.push(vec3.clone(tunnel.splinePoints[0].pos));
        }
      }
    }
    return entrancePoints;
  }

  // Prepends the system-wide tunnels and reassigns sequential IDs (Carbon
  // ReassignTunnelIDsAndAddSystemTunnels, cpp:464-494).

  /**
   * Prepends the system-wide tunnels to this behavior's local ones and renumbers
   * every tunnel's tunnelID to its index in that flattened list (Carbon
   * ReassignTunnelIDsAndAddSystemTunnels, cpp:464-494), then clears the
   * reassignment flag - the IDs agent scratch records store are indices into
   * exactly this list.
   *
   * @param {object} system The behavior system whose tunnels are prepended.
   * @carbon
   */
  _ReassignTunnelIDsAndAddSystemTunnels(system)
  {
    const localTunnels = this._privateTunnels.slice();
    const systemTunnels = system.GetTunnels();
    this._privateTunnels.length = 0;
    this._privateTunnels.push(...systemTunnels, ...localTunnels);
    for (let id = 0; id < this._privateTunnels.length; id++)
    {
      this._privateTunnels[id].tunnelID = id;
    }
    this._shouldReassignTunnelIDs = false;
  }

  // Steers the agent through one tunnel; returns true when it passed the last
  // point (Carbon ProcessTunnel, cpp:220-299). Mutates data.tunnelPoint and
  // this._desiredVector.

  /**
   * Steers one agent toward the next spline point of a tunnel, adding a random
   * offset within the tunnel cylinder so drones wander while transiting (Carbon
   * ProcessTunnel, cpp:220-299); returns true once the agent has passed the
   * tunnel's last point. Mutates the agent's scratch tunnelPoint and the
   * behavior's shared desired vector.
   *
   * @param {object} agent The agent in the tunnel.
   * @param {object} tunnel The tunnel the agent follows.
   * @param {ProcessLifetimeData} data The agent's scratch record; its tunnelPoint advances.
   * @param {number} boundingSphere The group's bounding sphere radius.
   * @returns {boolean} True once the agent has passed the tunnel's last point.
   * @carbon
   */
  _ProcessTunnel(agent, tunnel, data, boundingSphere)
  {
    const points = tunnel.splinePoints;
    if (points.length === 0)
    {
      return false;
    }

    // if we've reached the end of the tunnel
    if (data.tunnelPoint === points.length)
    {
      return true;
    }
    const pointID = data.tunnelPoint;
    const point = points[pointID];
    if (!point)
    {
      return false;
    }

    vec3.subtract(TARGET_VECTOR, point.pos, agent.position);

    // Carbon compares against *begin()/*end() by value; the intent is the
    // first/last spline point.
    if (pointID === 0)
    {
      vec3.copy(VECTOR_BETWEEN, point.rot);
    }
    else
    {
      vec3.copy(VECTOR_BETWEEN, points[pointID - 1].rot);
    }

    const lengthBetweenPoints = vec3.length(VECTOR_BETWEEN);

    if (lengthBetweenPoints !== 0)
    {
      const dotProd = vec3.dot(TARGET_VECTOR, VECTOR_BETWEEN);
      vec3.scale(VECTOR_PROJ, VECTOR_BETWEEN, dotProd / (lengthBetweenPoints * lengthBetweenPoints));
      vec3.subtract(OFFSET, VECTOR_PROJ, TARGET_VECTOR);
      vec3.normalize(OFFSET, OFFSET);
      vec3.scale(OFFSET, OFFSET, tunnel.cylWidth / 2);

      // add a random offset so drones wander around the tunnel while seeking
      // the next point (Carbon cpp:253-257, uniform in +-cylWidth*wander)
      const wanderSpan = tunnel.cylWidth * this.wanderAmount;
      for (let i = 0; i < 3; i++)
      {
        OFFSET[i] += -wanderSpan + carbonRandom.triFloatRandom01() * 2 * wanderSpan;
      }

      vec3.add(TARGET_VECTOR, TARGET_VECTOR, OFFSET);
    }

    if (pointID === points.length - 1)
    {
      vec3.copy(this._desiredVector, point.rot);

      // the Dot product is positive if the agent is facing the target point
      if (vec3.dot(TARGET_VECTOR, agent.rotation) < 0 || vec3.length(TARGET_VECTOR) > 2 * lengthBetweenPoints)
      {
        return true;
      }
    }
    else
    {
      const lengthFromShip = vec3.length(TARGET_VECTOR);

      let blendingMod = 0;

      if (lengthBetweenPoints !== 0)
      {
        blendingMod = Math.min(1, Math.max(0, (lengthBetweenPoints - lengthFromShip) / lengthBetweenPoints));
        blendingMod = blendingMod * blendingMod;
      }

      vec3.normalize(TARGET_NORMALIZED, TARGET_VECTOR);
      vec3.add(BLEND_VECTOR, point.rot, TARGET_VECTOR);
      vec3.normalize(BLEND_VECTOR, BLEND_VECTOR);
      vec3.scale(this._desiredVector, TARGET_NORMALIZED, 0.8 * (1 - blendingMod));
      vec3.scaleAndAdd(this._desiredVector, this._desiredVector, BLEND_VECTOR, (1 - 0.8) * blendingMod);

      vec3.normalize(DESIRED_NORMALIZED, this._desiredVector);
      if (vec3.dot(TARGET_NORMALIZED, DESIRED_NORMALIZED) < 0.8)
      {
        vec3.copy(this._desiredVector, TARGET_VECTOR);
      }

      if ((lengthFromShip - boundingSphere) < tunnel.cylWidth / 1.5)
      {
        data.tunnelPoint++;
      }
    }

    return false;
  }

  // Assigns the exit tunnel whose entry point is closest to the agent (Carbon
  // FindAndAssignAnExitTunnel, cpp:301-327).

  /**
   * Assigns the agent the exit tunnel whose first spline point is closest to it,
   * or marks the exit as already used when no exit tunnel exists so the agent is
   * removed instead (Carbon FindAndAssignAnExitTunnel, cpp:301-327).
   *
   * @param {object} agent The agent leaving.
   * @param {ProcessLifetimeData} data The agent's scratch record; receives the exit tunnel.
   * @carbon
   */
  _FindAndAssignAnExitTunnel(agent, data)
  {
    let closestPointIndex = -1;
    let lengthSqToClosestPoint = -1;
    let index = 0;
    const privateTunnels = this._privateTunnels;
    for (let i = 0; i < privateTunnels.length; i++)
    {
      const tunnel = privateTunnels[i];
      if (tunnel.tunnelGroupType === TunnelGroupType.EXIT_TUNNELS && tunnel.splinePoints.length !== 0)
      {
        vec3.subtract(TARGET_VECTOR, tunnel.splinePoints[0].pos, agent.position);
        const lengthSq = vec3.squaredLength(TARGET_VECTOR);
        if (lengthSqToClosestPoint === -1 || lengthSq < lengthSqToClosestPoint)
        {
          lengthSqToClosestPoint = lengthSq;
          closestPointIndex = index;
        }
      }
      index++;
    }
    if (closestPointIndex !== -1)
    {
      data.assignedLifeTimeTunnel = closestPointIndex;
    }
    else
    {
      data.hasUsedExitTunnel = true;
    }
  }

  // Places the very first spawn somewhere along a random entrance tunnel's
  // curve (Carbon FindInitialSpawnPoint, cpp:329-388).

  /**
   * Places the very first spawn at a random time along a random entrance tunnel's curve, ageing the agent by the fraction of the tunnel it skipped and setting the spline point it resumes from (Carbon FindInitialSpawnPoint, cpp:329-388). Prefers this behavior's own tunnel groups and falls back to the system-wide ones.
   * Random draws delegate to the matching generator in global/math/random.js.
   * The curve's GetValue fills the caller's output buffer and returns it. Native zero-length division is preserved;
   * JavaScript NaN storage does not emulate C++ undefined float-to-int conversion.
   *
   * @param {object} drone - the agent being spawned; moved to the spawn position and aged
   * @param {ProcessLifetimeData} data - the agent's scratch record; receives the spline point to resume from
   * @param {Float32Array} pos - caller-owned; receives the chosen spawn position
   * @param {Array} systemTunnels - the system-wide tunnel groups, used when this behavior has none
   * @returns {boolean} false when no entrance tunnel with loaded curves is available
   * @carbon
   */
  _FindInitialSpawnPoint(drone, data, pos, systemTunnels)
  {
    // if we have local tunnels use them, otherwise use system-wide ones
    let tunnels;
    if (this.splineTunnels.length !== 0)
    {
      tunnels = this.splineTunnels;
    }
    else if (systemTunnels.length !== 0)
    {
      tunnels = systemTunnels;
    }
    else
    {
      return false;
    }

    // pick a random splineTunnel
    const splineTunnel = tunnels[(carbonRandom.crtRand() % (tunnels.length))];

    const curveSets = splineTunnel.GetCurveSets();

    // return early if there are no curves or the curves aren't loaded
    if (curveSets.length === 0)
    {
      return false;
    }

    const groupType = splineTunnel.GetTunnelGroupType();
    if (groupType === TunnelGroupType.ENTRANCE_TUNNELS)
    {
      // we can have more than 1 curve so pick a random curve
      const curve = curveSets[(carbonRandom.crtRand() % (curveSets.length))];

      // get random time
      const length = Math.trunc(curve.Length());
      const time = (carbonRandom.crtRand() % ((length + 1)));

      // get value at time
      vec3.copy(pos, curve.GetValue(time, pos));

      // Carbon quirk (ProcessLifetime.cpp:376-384): zero length divides 0 by 0.
      // JS retains NaN for tunnelPoint; the native NaN-to-int conversion is undefined.
      const stepSize = time / length;

      // Get the next pointID
      const breakPoints = splineTunnel.GetNumBreakPoints();
      const pointID = Math.floor(stepSize * breakPoints + 1) + 0.5;

      vec3.copy(drone.position, pos);
      drone.lifetime += stepSize * pointID;
      data.tunnelPoint = Math.trunc(pointID);

      return true;
    }
    return false;
  }

  // Picks a jittered entrance point for a respawning drone and assigns it the
  // matching tunnel (Carbon FindASpawnPoint, cpp:390-426). The candidate
  // lists are allocated here - a respawn event, not the steady per-frame path.

  /**
   * Picks a random entrance tunnel for a respawning agent, jitters its first
   * spline point within that tunnel's point-of-no-return size, moves the agent
   * and the group's spawn position there, orients the agent along the point's
   * direction and assigns it the matching tunnel (Carbon FindASpawnPoint,
   * cpp:390-426); the candidate lists are allocated here because this is a
   * respawn event, not the steady per-frame path.
   *
   * @param {object} agent The respawning agent.
   * @param {ProcessLifetimeData} data The agent's scratch record; receives the entrance tunnel.
   * @param {object} group The owning BehaviorGroup; its spawn position moves to the chosen point.
   * @carbon
   */
  _FindASpawnPoint(agent, data, group)
  {
    const potentialPoints = [];
    const potentialRotations = [];
    const tunnelIndex = [];

    const privateTunnels = this._privateTunnels;
    for (let j = 0; j < privateTunnels.length; j++)
    {
      const tunnel = privateTunnels[j];
      if (tunnel.tunnelGroupType === TunnelGroupType.ENTRANCE_TUNNELS && tunnel.splinePoints.length !== 0)
      {
        const point = vec3.clone(tunnel.splinePoints[0].pos);
        for (let i = 0; i < 3; i++)
        {
          point[i] += -tunnel.pointOfNoReturnSize + carbonRandom.triFloatRandom01() * 2 * tunnel.pointOfNoReturnSize;
        }
        potentialPoints.push(point);
        potentialRotations.push(tunnel.splinePoints[0].rot);
        tunnelIndex.push(tunnel.tunnelID);
      }
    }

    if (potentialPoints.length === 0)
    {
      return;
    }

    const randomNbr = (carbonRandom.crtRand() % (potentialPoints.length));
    vec3.copy(group.spawnPosition, potentialPoints[randomNbr]);
    vec3.copy(agent.position, potentialPoints[randomNbr]);
    // Carbon TriQuaternionRotationArc(&agent.rotation, &zAxis, &potentialRotations[n])
    // (ProcessLifetime.cpp:423); it normalizes internally.
    quat.rotationArcCarbon(agent.rotation, Z_AXIS, potentialRotations[randomNbr]);

    data.assignedLifeTimeTunnel = tunnelIndex[randomNbr];
  }

}
