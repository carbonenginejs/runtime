import { BeClasses } from "#exposure/registry";
import { BlueList, IListNotify } from "#blue";

import { exposure as be } from "#be";
// Source: trinity/trinity/Eve/SpaceObject/Children/Behaviors/FollowASpline.h
import { INotify } from "#exposure/interfaces/INotify";
//   trinity/trinity/Eve/SpaceObject/Children/Behaviors/FollowASpline.cpp
// Hand-maintained from Carbon source, promoted out of generated intake.
import { IBehavior } from "./IBehavior.js";
import { meta, type } from "#schema";
import { Formation } from "./Formation.js";
import { SplineTunnelGroup } from "./tunnels/SplineTunnelGroup.js";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { ITr2DebugRenderer2 } from "../../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../../blue/interfaces/Tr2DebugObjectReference.js";
import { TunnelGroupType } from "./enums.js";
import { BLUELISTEVENT } from "#consts/blue";
import { TelemetryZone } from "../../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../../global/statistics/trinityTelemetryCategory.js";

// Module scratch for the per-agent loop (behavior updates run sequentially).
const DIST = vec3.create();
const TARGET_VECTOR = vec3.create();
const VECTOR_BETWEEN = vec3.create();
const VECTOR_PROJ = vec3.create();
const OFFSET = vec3.create();
const TARGET_NORMALIZED = vec3.create();
const BLEND_VECTOR = vec3.create();
const DESIRED_NORMALIZED = vec3.create();
const PULL_FORCE = vec3.create();
const FORCE_OFFSET = vec3.create();
const NO_FORCES = [];

// Debug-draw scratch (debug drawing runs sequentially).
const DEBUG_TRANSFORM = mat4.create();

/** A steering behaviour that pulls unassigned drones into spline tunnel entrances and steers locked drones along their assigned tunnel's points toward the exit. */
@be.define({
  name: "FollowASpline",
  notOwned: [
    "privateTunnels"
  ],
  // FollowASpline.h:25-28: the C++ base list, in Carbon's order.
  inherit: [ IBehavior, IListNotify, INotify ],
  // FollowASpline_Blue.cpp:22-37, in Carbon's order.
  interfaces: [ IBehavior, INotify ],
  members: [
    [ be.ATTR_CHOOSER, "tunnelGroupType", be.READWRITE | be.PERSIST | be.ENUM, "trinity.SplineTunnelGroup.TunnelGroupType" ],
    [ be.ATTR_CHOOSER, "behaviorPriority", be.READWRITE | be.PERSIST | be.NOTIFY | be.ENUM, "trinity.IBehavior.ProcessPriority" ],
    [ be.ATTR, "enabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "behaviorWeight", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "smoothPullFactor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "cornerSmoothener", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "splineTunnels", be.READ | be.PERSIST ],
    [ be.METHOD, "remapTunnels", be.WRAP, "UpdateTunnelRegistry" ]
  ]
})
export class FollowASpline extends IBehavior
{

  /**
   * Flattened CPU tunnel references used by the behavior system.
   *
   * @carbon
   */
  @type.object.ref.array("SplineTunnel")
  privateTunnels = [];

  /** @carbon */
  @type.boolean
  shouldReassignTunnelIDs = true;

  /**
   * m_priority (int32_t) [READWRITE, PERSIST, NOTIFY, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObject/Children/Behaviors/FollowASpline_Blue.cpp:29); chooser BehaviorPriorityChooser (trinity/trinity/Eve/SpaceObject/Children/Behaviors/Allign_Blue.cpp:8).
   */
  @type.int32
  @type.enum("trinity.IBehavior.ProcessPriority")
  behaviorPriority = 0;

  /**
   * m_tunnelGroupType (TunnelGroupType - enum TunnelGroupType) [READWRITE, PERSIST, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObject/Children/Behaviors/FollowASpline_Blue.cpp:27); chooser FollowASplineTunnelGroupTypeChooser (trinity/trinity/Eve/SpaceObject/Children/Behaviors/FollowASpline_Blue.cpp:8).
   */
  @type.int32
  @type.enum("trinity.SplineTunnelGroup.TunnelGroupType")
  tunnelGroupType = 2;

  /** m_splineTunnels (PSplineTunnelGroupVector) [READ, PERSIST] */
  @type.list("SplineTunnelGroup")
  splineTunnels = new BlueList();

  /** m_smoothPullFactor (float) [READWRITE, PERSIST] */
  @type.float32
  smoothPullFactor = 0.8;

  /** m_behaviorWeight (float) [READWRITE, PERSIST] */
  @type.float32
  behaviorWeight = 600;

  /** m_enabled (bool) [READWRITE, PERSIST] */
  @type.boolean
  enabled = true;

  /** m_cornerSmoothener (float) [READWRITE, PERSIST] */
  @type.float32
  cornerSmoothener = 0.8;

  // Carbon m_frameCounter/m_framesBetweenUpdates/m_lastPullForces/
  // m_targetPointVector/m_desiredVector runtime state.
  /** @carbon */
  _frameCounter = 0;

  /** @carbon */
  _framesBetweenUpdates = 11;

  /** @carbon */
  _lastPullForces = [];

  /** @carbon */
  _targetPointVector = [];

  /** @carbon */
  _desiredVector = vec3.create();

  /** Reused for Carbon's local forceVectors (FollowASpline.cpp:205); CalculateBehavior returns it. */
  _returnForces = [];

  /**
   * Carbon FollowASpline constructor (cpp:19).
   *
   * @implemented
   */
  constructor()
  {
    super();
    this.splineTunnels.SetNotify(this);
  }

  /**
   * Carbon FollowASpline::GetProcessPriority (cpp:32-35).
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
   * Carbon FollowASpline::OnModified (cpp:26-30).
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
   * Carbon OnListModified (FollowASpline.cpp:37-67): only the spline-tunnels
   * list is watched, and the donor's INSERTED, REMOVED and LOADFINISHED
   * branches are textually identical - each hands the group a bound
   * UpdateTunnelRegistry callback with debug colour 0xff5555aa. One body
   * here; the duplication is the donor's, not three behaviours.
   *
   * Carbon quirk, reproduced: LOADFINISHED carries no value and, unlike
   * ProcessLifetime, this handler never rebuilds the registry, so a loaded
   * behavior holds only system tunnels until remapTunnels runs.
   *
   * @param {number} event BLUELISTEVENT bits describing the change.
   * @param {number} _key List key of the change; unused.
   * @param {number} _key2 Second list key of the change; unused.
   * @param {*} value The inserted or removed tunnel group.
   * @param {BlueList} theList The list that changed; only splineTunnels is handled.
   * @implemented
   * @carbon
   */
  OnListModified(event, _key, _key2, value, theList)
  {
    if (theList !== this.splineTunnels) return;

    const kind = event & BLUELISTEVENT.BELIST_EVENTMASK;
    if (kind !== BLUELISTEVENT.BELIST_INSERTED && kind !== BLUELISTEVENT.BELIST_REMOVED && kind !== BLUELISTEVENT.BELIST_LOADFINISHED) return;

    // Carbon BlueCastPtr<SplineTunnelGroup>( value ) (FollowASpline.cpp:44-58).
    const handler = BeClasses.DynamicCast(value, SplineTunnelGroup);
    if (handler)
    {
      handler.SetSystemTunnelFunctionReferenceAndColor(() => this.UpdateTunnelRegistry(), 0xFF5555AA);
    }
  }

  /**
   * Per-agent scratch record count (Carbon sizeof(FollowASplineData)).
   *
   * @returns {number} Always 1: one scratch record per agent.
   * @adapted Carbon returns a byte size; the JS port models scratch as one plain record per agent, so any non-zero
   *   value means 'has scratch'.
   * @carbon
   */
  GetScratchMemorySize()
  {
    return 1;
  }

  /**
   * Fresh per-agent scratch record (Carbon FollowASplineData placement init).
   *
   * @returns {{tunnelLock: number, tunnelPoint: number}} A fresh scratch record.
   * @adapted Carbon initializes caller-provided raw memory; the JS port returns the fresh record instead.
   * @carbon
   */
  InitializeScratch()
  {
    return {
      tunnelLock: -1,
      tunnelPoint: 0
    };
  }

  /**
   * Pulls unassigned agents into tunnel entrances, steers locked agents along
   * their tunnel points, and replays cached pull forces on skip frames
   * (Carbon CalculateBehavior, cpp:201-293).
   *
   * @adapted Debug force pairs are only collected when group.collectForces is set, keeping the per-agent loop
   *   allocation-free.
   * @param {Array} agents - DroneAgent records
   * @param {Array} scratchData - per-agent FollowASplineData records
   * @param {number} _deltaTime
   * @param {Object} group - owning BehaviorGroup
   * @param {Object} system - owning EveChildBehaviorSystem
   * @param {Array} _dronesInSearchRadius - unused
   * @returns {Array} debug force pairs when group.collectForces is on
   * @carbon
   */
  CalculateBehavior(agents, scratchData, _deltaTime, group, system, _dronesInSearchRadius)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "FollowASpline::CalculateBehavior");
    try
    {
      if (!this.enabled)
      {
        return NO_FORCES;
      }

      if (this._frameCounter >= this._framesBetweenUpdates)
      {
        this._frameCounter = 0;
      }
      else
      {
        this._frameCounter++;
      }

      const forceVectors = this._returnForces;
      forceVectors.length = 0;

      if (this._frameCounter === 0)
      {
        if (this.shouldReassignTunnelIDs)
        {
          this._ReassignTunnelIDsAndAddSystemTunnels(system);
          group.InitializeGeometryResource(); // reset all agents
          return forceVectors;
        }

        this._targetPointVector.length = 0;

        let pullCount = 0;
        for (let c = 0; c < agents.length; c++)
        {
          const drone = agents[c];
          const data = scratchData[c];

          vec3.set(this._desiredVector, 0, 0, 0);
          let rampingForce = 1;

          if (data.tunnelLock === -1)
          {
            rampingForce = this._ProcessTunnelEntrances(drone, this.privateTunnels, data);
          }

          // tunnelLock can change in ProcessTunnelEntrances so if->else is not
          // equivalent
          if (data.tunnelLock !== -1)
          {
            if (this._ProcessAssignedTunnel(drone, this.privateTunnels, group, data))
            {
              // If process returns true we update all the drones as a unit and
              // skip if they are in a Formation
              if (this._CheckForAndUpdateFormation(agents, group, scratchData, data.tunnelLock, data.tunnelPoint))
              {
                // all drones have been updated so we break
                break;
              }
            }
          }

          const pullForce = this._PullForceAt(pullCount);
          pullCount++;

          if (vec3.squaredLength(this._desiredVector) === 0)
          {
            vec3.set(pullForce, 0, 0, 0);
            continue;
          }

          vec3.normalize(PULL_FORCE, this._desiredVector);
          if (group.collectForces)
          {
            vec3.scale(FORCE_OFFSET, PULL_FORCE, group.GetBoundingSphereRadius());
            forceVectors.push(vec3.add(vec3.create(), drone.position, FORCE_OFFSET));
          }
          vec3.scale(PULL_FORCE, PULL_FORCE, this.behaviorWeight * rampingForce);
          if (group.collectForces)
          {
            forceVectors.push(vec3.clone(PULL_FORCE));
          }
          vec3.add(drone.acceleration, drone.acceleration, PULL_FORCE);
          vec3.copy(pullForce, PULL_FORCE);
        }
        this._lastPullForces.length = pullCount;
      }
      else
      {
        if (this._lastPullForces.length === 0)
        {
          return forceVectors;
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
            forceVectors.push(vec3.add(vec3.create(), agent.position, FORCE_OFFSET));
            forceVectors.push(vec3.clone(pullForce));
          }
          c++;
        }
      }
      return forceVectors;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon UpdateTunnelRegistry (cpp:319-335): clear the private list,
   * flatten every group's tunnels into it, and raise the reassign flag so
   * ReassignTunnelIDsAndAddSystemTunnels renumbers on the next tick.
   *
   * @implemented
   */
  @meta.ui({
    icon: "far-bomb",
    placement: "TOOLBAR"
  })
  UpdateTunnelRegistry()
  {
    this.privateTunnels.length = 0;
    const splineTunnels = this.splineTunnels;
    for (let i = 0; i < splineTunnels.length; i++)
    {
      const group = splineTunnels[i];
      this.privateTunnels.push(...group.GetTunnels());
    }
    this.shouldReassignTunnelIDs = true;
  }

  /**
   * Blue exposure "remapTunnels" of UpdateTunnelRegistry (FollowASpline_Blue.cpp:37).
   *
   * @returns {Array} The rebuilt private tunnel list.
   * @adapted
   */
  remapTunnels()
  {
    this.UpdateTunnelRegistry();
    return this.privateTunnels;
  }

  // Prepends the system-wide tunnels and reassigns sequential IDs (Carbon
  // ReassignTunnelIDsAndAddSystemTunnels, cpp:337-370).
  /**
   * Prepends the system-wide tunnels to the private tunnel list and reassigns every tunnel a sequential identifier.
   *
   * @param {object} system The behavior system whose tunnels are prepended.
   * @carbon
   */
  _ReassignTunnelIDsAndAddSystemTunnels(system)
  {
    const tunnels = system.GetTunnels();

    for (let i = 0; i < tunnels.length; i++)
    {
      const tunnel = tunnels[i];
      this.privateTunnels.unshift(tunnel);
    }

    let id = 0;

    if (tunnels.length !== 0)
    {
      id = tunnels[tunnels.length - 1].tunnelID;
    }

    if (this.privateTunnels.length === 0)
    {
      this.shouldReassignTunnelIDs = false;
      return;
    }

    const privateTunnels = this.privateTunnels;
    for (let i = 0; i < privateTunnels.length; i++)
    {
      const tunnel = privateTunnels[i];
      tunnel.tunnelID = id;
      id++;
    }

    this.shouldReassignTunnelIDs = false;
  }

  // Pull-in test against the tunnel entrance spheres (Carbon
  // ProcessTunnelEntrances, cpp:70-104). Returns the ramping force and may
  // lock the agent to a tunnel; mutates this._desiredVector.
  /**
   * Tests an unassigned agent against each tunnel's entrance sphere, locking it to a tunnel once inside the point-of-no-return radius and otherwise building a pull force as it nears.
   *
   * @param {object} agent The unassigned agent.
   * @param {Array} tunnels The tunnels to test.
   * @param {object} data The agent's scratch record; receives the tunnel lock.
   * @returns {number} The ramping pull factor in 0..1: 0 for a tunnel of another group type, 1 when no pull applies.
   * @carbon
   */
  _ProcessTunnelEntrances(agent, tunnels, data)
  {
    // not associated with a tunnel
    for (let i = 0; i < tunnels.length; i++)
    {
      const tunnel = tunnels[i];
      if (tunnel.tunnelGroupType !== TunnelGroupType.OTHER_TUNNELS)
      {
        return 0;
      }

      if (tunnel.splinePoints.length === 0)
      {
        continue;
      }

      vec3.subtract(DIST, tunnel.splinePoints[0].pos, agent.position);
      const length = vec3.length(DIST);
      if (length < tunnel.pointOfNoReturnSize)
      {
        data.tunnelLock = tunnel.tunnelID;
        data.tunnelPoint = 0;
      }
      else if (length < tunnel.pullSize)
      {
        if (tunnel.pullSize === tunnel.pointOfNoReturnSize)
        {
          continue;
        }

        // normalize the distance between outer and inner spheres to increase
        // pull-strength
        let mod = (length - tunnel.pointOfNoReturnSize) / (tunnel.pullSize - tunnel.pointOfNoReturnSize);
        mod = 1 - Math.max(0, Math.min(mod, 1));
        vec3.copy(this._desiredVector, DIST);
        return Math.min(1, Math.max(0, 1 - this.smoothPullFactor + this.smoothPullFactor * mod));
      }
    }
    return 1;
  }

  // Steers a locked agent along its tunnel (Carbon ProcessAssignedTunnel,
  // cpp:107-189). Returns true when the tunnel state advanced; mutates the
  // scratch record and this._desiredVector.
  /**
   * Steers a locked agent toward its current spline point, blending toward the next for smooth cornering, and advances or releases the lock as it arrives or drifts away.
   *
   * @param {object} agent The locked agent.
   * @param {Array} tunnels The tunnels.
   * @param {BehaviorGroup} group The owning behavior group.
   * @param {object} data The agent's scratch record.
   * @returns {boolean} True when the agent advanced to the next point or its lock was released.
   * @carbon
   */
  _ProcessAssignedTunnel(agent, tunnels, group, data)
  {
    if (data.tunnelLock > tunnels.length)
    {
      return false;
    }

    const tunnel = tunnels[data.tunnelLock];
    if (!tunnel || tunnel.splinePoints.length === 0)
    {
      return false;
    }
    const points = tunnel.splinePoints;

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
      // an offset is added to the target point so they don't all follow the
      // same line
      const dotProd = vec3.dot(TARGET_VECTOR, VECTOR_BETWEEN);
      vec3.scale(VECTOR_PROJ, VECTOR_BETWEEN, dotProd / (lengthBetweenPoints * lengthBetweenPoints));
      vec3.subtract(OFFSET, VECTOR_PROJ, TARGET_VECTOR);
      vec3.normalize(OFFSET, OFFSET);
      vec3.scaleAndAdd(TARGET_VECTOR, TARGET_VECTOR, OFFSET, tunnel.cylWidth / 2);
    }

    // Carbon records every target point for debug rendering; the JS port only
    // collects them in debug (collectForces) mode to keep the loop
    // allocation-free.
    if (group.collectForces)
    {
      this._targetPointVector.push(vec3.add(vec3.create(), TARGET_VECTOR, agent.position));
    }

    // Fix (FollowASpline.cpp:143; Carbon known defect CE-29): Carbon compares the point with *splinePoints.end(), a
    // read past the end, so its last-point branch normally fails and tunnelPoint can run past the last point. Here the
    // last point is tested by its index.
    if (pointID === points.length - 1)
    {
      vec3.copy(this._desiredVector, point.rot);

      // the Dot product is positive if the agent is facing the target point
      if (vec3.dot(TARGET_VECTOR, agent.rotation) < 0)
      {
        data.tunnelLock = -1;
        data.tunnelPoint = 0;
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
      this.cornerSmoothener = Math.min(1, Math.max(0, this.cornerSmoothener));
      vec3.normalize(TARGET_NORMALIZED, TARGET_VECTOR);
      vec3.add(BLEND_VECTOR, point.rot, TARGET_VECTOR);
      vec3.normalize(BLEND_VECTOR, BLEND_VECTOR);
      vec3.scale(this._desiredVector, TARGET_NORMALIZED, this.cornerSmoothener * (1 - blendingMod));
      vec3.scaleAndAdd(this._desiredVector, this._desiredVector, BLEND_VECTOR, (1 - this.cornerSmoothener) * blendingMod);
      vec3.normalize(DESIRED_NORMALIZED, this._desiredVector);
      if (vec3.dot(TARGET_NORMALIZED, DESIRED_NORMALIZED) < this.cornerSmoothener)
      {
        vec3.copy(this._desiredVector, TARGET_VECTOR);
      }

      if ((lengthFromShip - group.GetBoundingSphereRadius()) < tunnel.cylWidth / 1.5)
      {
        data.tunnelPoint++;
        return true;
      }

      // rework into cylinder collision
      if (lengthFromShip > (group.GetBoundingSphereRadius() + lengthBetweenPoints * 1.5) &&
        vec3.dot(TARGET_VECTOR, VECTOR_BETWEEN) < 0)
      {
        data.tunnelLock = -1;
        data.tunnelPoint = 0;
        return true;
      }
    }
    return false;
  }

  // When the group is in Formation, locks every drone to the same tunnel
  // point so they advance as a unit (Carbon CheckForAndUpdateFormation,
  // cpp:295-317).
  /**
   * Locks every agent to the same tunnel and tunnel point while the group's formation behaviour is active, so the group advances as a unit.
   *
   * @param {Array} agents The group's agents.
   * @param {BehaviorGroup} group The owning behavior group.
   * @param {Array} scratchData The agents' scratch records.
   * @param {number} tunnel The tunnel to lock every agent to.
   * @param {number} tunnelPoint The tunnel point to lock every agent to.
   * @returns {boolean} True when the group is in formation and every agent was updated.
   * @carbon
   */
  _CheckForAndUpdateFormation(agents, group, scratchData, tunnel, tunnelPoint)
  {
    // Carbon dynamic_cast<Formation*>( group.GetBehaviorByName( "Formation" ) ) (FollowASpline.cpp:297-304).
    const formation = BeClasses.DynamicCast(group.GetBehaviorByName("Formation"), Formation);

    if (formation && formation.InFormation())
    {
      for (let c = 0; c < agents.length; c++)
      {
        const data = scratchData[c];
        data.tunnelLock = tunnel;
        data.tunnelPoint = tunnelPoint;
      }
      return true;
    }
    return false;
  }

  /**
   * Carbon FollowASpline::GetDebugOptions (cpp:372-375).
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
   * Carbon FollowASpline::RenderDebugInfo (cpp:377-392): a small sphere at
   * every collected target point, then each spline tunnel group's own debug
   * geometry. Carbon's trailing `return;` closes the block and changes
   * nothing, so it is not repeated.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @param {Array} _agents DroneAgent records (unused, as in Carbon).
   * @param {mat4} parentWorldLocation Places the target points in world space.
   * @carbon
   */
  RenderDebugInfo(renderer, _agents, parentWorldLocation)
  {
    if (renderer.HasOption(this, "SplineTunnels"))
    {
      const targetPointVector = this._targetPointVector;
      for (let i = 0; i < targetPointVector.length; i++)
      {
        const tPoint = targetPointVector[i];
        // Carbon (row-vector): TranslationMatrix( *tPoint ) * parentWorldLocation.
        mat4.translate(DEBUG_TRANSFORM, parentWorldLocation, tPoint);
        renderer.DrawSphere__TransformRadius(Tr2DebugObjectReference.create__Object(this), DEBUG_TRANSFORM, 2, 6, ITr2DebugRenderer2.Effect.Wireframe, Tr2DebugColor.create__Uint32(0xff114444));
      }

      const splineTunnels = this.splineTunnels;
      for (let i = 0; i < splineTunnels.length; i++)
      {
        const t = splineTunnels[i];
        t.RenderDebugInfo(renderer, parentWorldLocation);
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

  /** IBehavior::TunnelGroupType (IBehavior.h:11-16). */
  static TunnelGroupType = TunnelGroupType;

}

// Exact native Blue exposure: only these identities participate in loading.
