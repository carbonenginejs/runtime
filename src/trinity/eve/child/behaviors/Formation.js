
import { exposure as be } from "#be";
// Source: trinity/trinity/Eve/SpaceObject/Children/Behaviors/Formation.h
//   trinity/trinity/Eve/SpaceObject/Children/Behaviors/Formation.cpp
// Hand-maintained from Carbon source, promoted out of generated intake.
import { IBehavior } from "./IBehavior.js";
import { type } from "#schema";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { ITr2DebugRenderer2 } from "../../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../../blue/interfaces/Tr2DebugObjectReference.js";
import { TelemetryZone } from "../../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../../global/statistics/trinityTelemetryCategory.js";

// Debug-draw scratch (debug drawing runs sequentially).
const DEBUG_TRANSFORM = mat4.create();
const DEBUG_POSITION = vec3.create();

// Module scratch for the per-agent loops (behavior updates run sequentially).
const ACCEL_NORMALIZED = vec3.create();
const GROUP_ALIGNMENT = vec3.create();
const SLOT_VECTOR = vec3.create();
const TARGET_DIR = vec3.create();
const UP_AXIS = vec3.fromValues(0, 1, 0);
const ROTATION_AXIS = vec3.create();
const ROTATION_QUAT = quat.create();
const FORMATION_ACCELERATION = vec3.create();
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

/** A steering behaviour that detects when a drone group's motion has converged, organises the agents into a rotating slot grid, and pulls each agent toward its assigned slot. */
@be.define({
  name: "Formation",
  // Formation.h:19-20: the C++ base list, in Carbon's order.
  inherit: [ IBehavior ],
  // Formation_Blue.cpp:12-24, in Carbon's order.
  interfaces: [ IBehavior ],
  members: [
    [ be.ATTR_CHOOSER, "behaviorPriority", be.READWRITE | be.PERSIST | be.NOTIFY | be.ENUM, "trinity.IBehavior.ProcessPriority" ],
    [ be.ATTR, "enabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "behaviorWeight", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "framesBetweenUpdates", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxFormationVelocityScaler", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "stubbornness", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "inFormation", be.READ ]
  ]
})
export class Formation extends IBehavior
{

  /**
   * m_priority (int32_t) [READWRITE, PERSIST, NOTIFY, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObject/Children/Behaviors/Formation_Blue.cpp:16); chooser BehaviorPriorityChooser (trinity/trinity/Eve/SpaceObject/Children/Behaviors/Allign_Blue.cpp:8).
   */
  @type.int32
  @type.enum("trinity.IBehavior.ProcessPriority")
  behaviorPriority = 0;

  /** m_behaviorWeight (float) [READWRITE, PERSIST] */
  @type.float32
  behaviorWeight = 300;

  /** m_inFormation (bool) [READ] */
  @type.boolean
  inFormation = false;

  /** m_maxFormationVelocityScaler (float) [READWRITE, PERSIST] */
  @type.float32
  maxFormationVelocityScaler = 0.85;

  /** m_stubbornness (int32_t) [READWRITE, PERSIST] */
  @type.int32
  stubbornness = 3;

  /** m_enabled (bool) [READWRITE, PERSIST] */
  @type.boolean
  enabled = true;

  /** m_framesBetweenUpdates (int32_t) [READWRITE, PERSIST] */
  @type.int32
  framesBetweenUpdates = 15;

  // Carbon runtime state: the slot grid (vec3 offsets from the formation
  // centre), its reservation flags, and the frame/consistency counters.
  /** @carbon */
  _formationGrid = [];

  /** @carbon */
  _formationGridReserver = [];

  /** @carbon */
  _formationPosition = vec3.create();

  /** @carbon */
  _formationSpeed = vec3.create();

  /** @carbon */
  _formationAcceleration = vec3.create();

  /** @carbon */
  _lastFormationAcceleration = vec3.create();

  /** @carbon */
  _isFormalizing = false;

  /** @carbon */
  _frameCounter = 0;

  /** @carbon */
  _stubbornnessCounter = 0;

  /**
   * Carbon Formation::GetProcessPriority (cpp:43-46).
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
   * Carbon Formation::GetBehaviorName (cpp:48-51).
   *
   * @implemented
   * @carbon
   */
  GetBehaviorName()
  {
    return "Formation";
  }

  /**
   * Per-agent scratch record count (Carbon sizeof(FormationData)).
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
   * Fresh per-agent scratch record (Carbon FormationData placement init).
   *
   * @returns {{assignedSlot: number}} A fresh scratch record.
   * @adapted Carbon initializes caller-provided raw memory; the JS port returns the fresh
   *   record instead.
   * @carbon
   */
  InitializeScratch()
  {
    return {
      assignedSlot: -1
    };
  }

  /**
   * Carbon Formation::InFormation (cpp:53-56).
   *
   * @returns {boolean} Whether the group is in formation.
   * @implemented
   * @carbon
   */
  InFormation()
  {
    return this.inFormation;
  }

  /**
   * Carbon Formation::Reset (cpp:261-264).
   *
   * @implemented
   * @carbon
   */
  Reset()
  {
    this._BreakFormation();
  }

  /**
   * Consistency-gated formation state machine: checks whether the agents keep
   * agreeing on a direction, forms/breaks the grid accordingly, and drives
   * agents to their assigned slots while formed (Carbon CalculateBehavior,
   * cpp:58-125).
   *
   * @implemented
   * @param {Array} agents - DroneAgent records
   * @param {Array} scratchData - per-agent FormationData records
   * @param {number} deltaTime
   * @param {Object} group - owning BehaviorGroup
   * @param {Object} _system - owning EveChildBehaviorSystem
   * @param {Array} _dronesInSearchRadius - unused
   * @returns {Array} empty (as Carbon)
   * @carbon
   */
  CalculateBehavior(agents, scratchData, deltaTime, group, _system, _dronesInSearchRadius)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Formation::CalculateBehavior");
    try
    {
      if (!this.enabled)
      {
        return NO_FORCES;
      }

      if (this._frameCounter >= this.framesBetweenUpdates)
      {
        // we'll do a check
        if (this._CheckIfFormalizing(agents, scratchData))
        {
          // we only enable formation if the check passes a few times in a row
          if (!this.inFormation && this._stubbornnessCounter >= this.stubbornness)
          {
            this._InitializeFormation(agents, scratchData, group.GetBoundingSphereRadius());
          }
          else
          {
            if (this._isFormalizing === true)
            {
              this._stubbornnessCounter++;
            }
            else
            {
              this._stubbornnessCounter = 0;
            }

            this._isFormalizing = true;
          }
        }
        else
        {
          if (this.inFormation && this._stubbornnessCounter >= this.stubbornness)
          {
            this._BreakFormation();
          }
          else
          {
            if (this._isFormalizing === true)
            {
              this._stubbornnessCounter++;
            }
            else
            {
              this._stubbornnessCounter = 0;
            }

            this._isFormalizing = false;
          }
        }
      }
      else
      {
        this._frameCounter++;
      }

      if (this.inFormation)
      {
        this._UpdateFormation(deltaTime, group);
        this._UpdateAgents(agents, scratchData, group.GetBoundingSphereRadius());
      }

      return NO_FORCES;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  // Tests whether the agents are being dragged the same way, only accounting
  // for behaviors that ran before this one (Carbon CheckIfFormalizing,
  // cpp:127-170).
  /**
   * Whether the agents' accelerations, or once formed their pull toward their assigned slots, agree on a common direction.
   *
   * @param {Array} agents The group's agents.
   * @param {Array} scratchData The agents' scratch records.
   * @returns {boolean} True when the agents agree on a direction.
   * @carbon
   */
  _CheckIfFormalizing(agents, scratchData)
  {
    if (agents.length === 0)
    {
      return false;
    }

    let disagreeingDrones = 0;
    vec3.normalize(GROUP_ALIGNMENT, agents[0].acceleration);
    vec3.set(this._formationAcceleration, 0, 0, 0);

    for (let c = 0; c < agents.length; c++)
    {
      const agent = agents[c];
      const data = scratchData[c];
      vec3.normalize(ACCEL_NORMALIZED, agent.acceleration);

      if (!(vec3.dot(ACCEL_NORMALIZED, GROUP_ALIGNMENT) > 0))
      {
        if (this.inFormation)
        {
          const slot = this._formationGrid[data.assignedSlot];
          if (slot)
          {
            vec3.add(SLOT_VECTOR, this._formationPosition, slot);
            vec3.subtract(SLOT_VECTOR, SLOT_VECTOR, agent.position);
            vec3.normalize(SLOT_VECTOR, SLOT_VECTOR);
            if (vec3.dot(ACCEL_NORMALIZED, SLOT_VECTOR) < 0)
            {
              disagreeingDrones++;
            }
          }
        }
        else
        {
          disagreeingDrones++;
          vec3.lerp(GROUP_ALIGNMENT, GROUP_ALIGNMENT, ACCEL_NORMALIZED, 0.5);
        }
      }

      vec3.add(this._formationAcceleration, this._formationAcceleration, ACCEL_NORMALIZED);
    }

    if (disagreeingDrones >= 0.1 * agents.length)
    {
      return false;
    }

    return true;
  }

  // Finds the centre point, builds the slot grid, and assigns each agent its
  // nearest free slot (Carbon InitializeFormation, cpp:172-195).
  /**
   * Computes the group's centre from the agent positions, builds the slot grid, assigns each agent a slot, and marks the group in formation.
   *
   * @param {Array} agents The group's agents.
   * @param {Array} scratchData The agents' scratch records.
   * @param {number} radius The spacing radius of the slot grid.
   * @carbon
   */
  _InitializeFormation(agents, scratchData, radius)
  {
    if (agents.length === 0)
    {
      return;
    }

    vec3.set(this._formationPosition, 0, 0, 0);
    vec3.set(TARGET_DIR, 0, 0, 0);

    for (let i = 0; i < agents.length; i++)
    {
      const agent = agents[i];
      vec3.add(this._formationPosition, this._formationPosition, agent.position);
      vec3.add(TARGET_DIR, TARGET_DIR, agent.acceleration);
    }

    vec3.scale(this._formationPosition, this._formationPosition, 1 / agents.length);

    this._CreateFormationGrid(agents, TARGET_DIR, radius);
    this._AssignSlots(agents, scratchData);

    this.inFormation = true;
  }

  // Builds a square slot grid facing the group's pull direction (Carbon
  // CreateFormationGrid, cpp:197-225). Grid slots are allocated here - a
  // formation-creation event, not the per-frame path.
  /**
   * Builds a square grid of slot offsets around the formation centre, oriented to face the group's average pull direction.
   *
   * @param {Array} agents The group's agents; their count sizes the grid.
   * @param {vec3} targetDir The group's average pull direction; normalized in place.
   * @param {number} radius The spacing radius of the slot grid.
   * @carbon
   */
  _CreateFormationGrid(agents, targetDir, radius)
  {
    targetDir[1] = this._formationPosition[1];
    vec3.normalize(targetDir, targetDir);

    const angle = vec3.angle(UP_AXIS, targetDir);
    quat.setAxisAngle(ROTATION_QUAT, UP_AXIS, angle);

    this._formationGrid.length = 0;
    this._formationGridReserver.length = 0;

    let num = agents.length;
    num = Math.floor(Math.sqrt(num - 1)) + 1;

    for (let i = 0; i < num; i++)
    {
      for (let j = 0; j < num; j++)
      {
        const r = 2.5 * radius;
        const slot = vec3.fromValues((-(num / 2) + i) * r, 0, (-(num / 2) + j) * r);
        vec3.applyQuaternion(slot, slot, ROTATION_QUAT);
        this._formationGrid.push(slot);
        this._formationGridReserver.push(false);
      }
    }
  }

  // Nearest-free-slot assignment (Carbon AssignSlots, cpp:227-258).
  /**
   * Assigns each agent to its nearest unreserved formation slot.
   *
   * @param {Array} agents The group's agents.
   * @param {Array} scratchData The agents' scratch records; receive the assigned slots.
   * @carbon
   */
  _AssignSlots(agents, scratchData)
  {
    for (let c = 0; c < agents.length; c++)
    {
      const agent = agents[c];
      const data = scratchData[c];
      let nearestSlot = -1;
      let closestLength = 0;
      for (let index = 0; index < this._formationGrid.length; index++)
      {
        if (!this._formationGridReserver[index])
        {
          vec3.add(SLOT_VECTOR, this._formationPosition, this._formationGrid[index]);
          vec3.subtract(SLOT_VECTOR, agent.position, SLOT_VECTOR);
          const lengthToSlot = vec3.squaredLength(SLOT_VECTOR);
          if (nearestSlot === -1 || lengthToSlot < closestLength)
          {
            nearestSlot = index;
            closestLength = lengthToSlot;
          }
        }
      }
      if (nearestSlot !== -1)
      {
        this._formationGridReserver[nearestSlot] = true;
        data.assignedSlot = nearestSlot;
      }
    }
  }

  // Carbon BreakFormation (cpp:266-277).
  /**
   * Resets the formation's position, speed and acceleration state and clears the slot grid, taking the group out of formation.
   *
   * @carbon
   */
  _BreakFormation()
  {
    vec3.set(this._formationPosition, 0, 0, 0);
    vec3.set(this._formationSpeed, 0, 0, 0);
    vec3.set(this._lastFormationAcceleration, 0, 0, 0);
    vec3.set(this._formationAcceleration, 0, 0, 0);
    this._isFormalizing = false;
    this.inFormation = false;
    this._formationGrid.length = 0;
    this._formationGridReserver.length = 0;
  }

  // Moves the formation centre like a single ship (Carbon UpdateFormation,
  // cpp:279-294).
  /**
   * Advances the formation centre each frame as if it were a single ship, applying inertia to its acceleration and clamping its speed.
   *
   * @param {number} deltaTime Elapsed seconds.
   * @param {BehaviorGroup} group The owning behavior group; supplies the maximum velocity.
   * @carbon
   */
  _UpdateFormation(deltaTime, group)
  {
    vec3.copy(FORMATION_ACCELERATION, this._formationAcceleration);

    this._calculateFormationInertia(FORMATION_ACCELERATION, deltaTime);

    vec3.add(this._formationSpeed, this._formationSpeed, FORMATION_ACCELERATION);
    ClampLength(this._formationSpeed, group.GetMaxVelocity() * this.maxFormationVelocityScaler);

    vec3.scaleAndAdd(this._formationPosition, this._formationPosition, this._formationSpeed, deltaTime);
  }

  // Limits the formation's angular speed and rotates the whole grid with it
  // (Carbon calculateFormationInertia, cpp:296-325).
  /**
   * Limits the formation's turn rate by rotating its acceleration toward the previous frame's direction, rotating the slot grid with it.
   *
   * @param {vec3} acceleration The formation acceleration, turned in place.
   * @param {number} deltaTime Elapsed seconds.
   * @implemented
   * @carbon
   */
  _calculateFormationInertia(acceleration, deltaTime)
  {
    vec3.normalize(ACCEL_NORMALIZED, acceleration);

    if (vec3.squaredLength(this._lastFormationAcceleration) !== 0)
    {
      vec3.cross(ROTATION_AXIS, this._lastFormationAcceleration, ACCEL_NORMALIZED);
      vec3.normalize(ROTATION_AXIS, ROTATION_AXIS);
      if (vec3.length(ROTATION_AXIS) === 0)
      {
        vec3.set(ROTATION_AXIS, 0, 1, 0);
      }
      let angle = vec3.angle(this._lastFormationAcceleration, ACCEL_NORMALIZED);
      const step = (0.1 + 2 / this._formationGrid.length) * deltaTime;
      // min( angle, step ) (cpp:309-310) keeps angle unless step is smaller: an empty grid's infinite step, or NaN at a
      // zero delta, leaves it, as in Carbon.
      if (step < angle) angle = step;

      if (angle > 0)
      {
        quat.setAxisAngle(ROTATION_QUAT, ROTATION_AXIS, angle);
        // Carbon rotates last frame's (unit) formation acceleration into the
        // working acceleration (TriVectorRotateQuaternion, cpp:314-315).
        vec3.applyQuaternion(acceleration, this._lastFormationAcceleration, ROTATION_QUAT);

        const formationGrid = this._formationGrid;
        for (let i = 0; i < formationGrid.length; i++)
        {
          const slot = formationGrid[i];
          vec3.applyQuaternion(slot, slot, ROTATION_QUAT);
        }
      }
    }
    vec3.normalize(this._lastFormationAcceleration, acceleration);
  }

  // Damps the other behaviors and pulls each agent toward its slot (Carbon
  // UpdateAgents, cpp:327-347).
  /**
   * Damps each agent's incoming acceleration, pulls it toward its assigned slot, and slows it as it nears that slot.
   *
   * @param {Array} agents The group's agents.
   * @param {Array} scratchData The agents' scratch records.
   * @param {number} radius The slot radius within which agents slow down.
   * @carbon
   */
  _UpdateAgents(agents, scratchData, radius)
  {
    const radiusSq = radius * radius;
    for (let c = 0; c < agents.length; c++)
    {
      const agent = agents[c];
      const data = scratchData[c];
      const slot = this._formationGrid[data.assignedSlot];
      if (!slot)
      {
        continue;
      }

      vec3.scale(agent.acceleration, agent.acceleration, 0.5); // reduce the effect of former behaviors

      vec3.add(SLOT_VECTOR, this._formationPosition, slot);
      vec3.subtract(SLOT_VECTOR, SLOT_VECTOR, agent.position);

      const distToSlot = vec3.squaredLength(SLOT_VECTOR);

      if (distToSlot < 2 * radiusSq)
      {
        // drones can slow down based on dist to target
        const damping = 0.5 + 0.5 * Math.min(Math.max(distToSlot / radiusSq - 0.5 * radius, 0), 1);
        vec3.scale(agent.velocity, agent.velocity, damping);
      }

      vec3.normalize(SLOT_VECTOR, SLOT_VECTOR);
      vec3.scaleAndAdd(agent.acceleration, agent.acceleration, SLOT_VECTOR, this.behaviorWeight);
    }
  }

  /**
   * Carbon Formation::GetDebugOptions (cpp:349-352).
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */
  GetDebugOptions(options)
  {
    options.add("Formation");
  }

  /**
   * Carbon Formation::RenderDebugInfo (cpp:354-367): while the formation is
   * forming, a sphere at its centre, one 100 units along its last
   * acceleration direction, and one at every grid slot.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @param {Array} _agents DroneAgent records (unused, as in Carbon).
   * @param {mat4} parentWorldLocation Places the formation in world space.
   * @carbon
   */
  RenderDebugInfo(renderer, _agents, parentWorldLocation)
  {
    const { Wireframe } = ITr2DebugRenderer2.Effect;
    if (renderer.HasOption(this, "Formation") && this._isFormalizing)
    {
      // Carbon (row-vector): TranslationMatrix( m_formationPosition ) * parentWorldLocation.
      mat4.translate(DEBUG_TRANSFORM, parentWorldLocation, this._formationPosition);
      renderer.DrawSphere__TransformRadius(Tr2DebugObjectReference.create__Object(this), DEBUG_TRANSFORM, 20, 8, Wireframe, Tr2DebugColor.create__Uint32(0xffff1111));

      // Carbon (row-vector): TranslationMatrix( m_formationPosition + Normalize( m_lastFormationAcceleration ) * 100 ) * parentWorldLocation.
      vec3.normalize(DEBUG_POSITION, this._lastFormationAcceleration);
      vec3.scaleAndAdd(DEBUG_POSITION, this._formationPosition, DEBUG_POSITION, 100);
      mat4.translate(DEBUG_TRANSFORM, parentWorldLocation, DEBUG_POSITION);
      renderer.DrawSphere__TransformRadius(Tr2DebugObjectReference.create__Object(this), DEBUG_TRANSFORM, 20, 8, Wireframe, Tr2DebugColor.create__Uint32(0xffff1111));

      const formationGrid = this._formationGrid;
      for (let i = 0; i < formationGrid.length; i++)
      {
        const point = formationGrid[i];
        // Carbon (row-vector): TranslationMatrix( m_formationPosition + *point ) * parentWorldLocation.
        vec3.add(DEBUG_POSITION, this._formationPosition, point);
        mat4.translate(DEBUG_TRANSFORM, parentWorldLocation, DEBUG_POSITION);
        renderer.DrawSphere__TransformRadius(Tr2DebugObjectReference.create__Object(this), DEBUG_TRANSFORM, 20, 8, Wireframe, Tr2DebugColor.create__Uint32(0xffff1111));
      }
    }
  }

}
