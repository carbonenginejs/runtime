import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObject/Children/Behaviors/IBehavior.h:7-79
import { meta } from "#schema";
import { ProcessPriority } from "./enums.js";
import { exposure as be } from "#be";


/** Contract for a drone steering behavior run by a BehaviorGroup; every method but CalculateBehavior has Carbon's default. */
export class IBehavior extends IRoot
{
  /**
   * Per-agent scratch size, none by default (h:29-32). Adapted: scratch is one plain record per agent, so any non-zero
   * answer means "has scratch".
   *
   * @implemented
   * @returns {number}
   * @carbon
   */
  GetScratchMemorySize()
  {
    return 0;
  }

  /**
   * Initializes one agent's scratch (h:34-36). Adapted: returns the fresh record; the default has none.
   *
   * @implemented
   * @returns {object|null}
   * @carbon
   */
  InitializeScratch()
  {
    return null;
  }

  /**
   * The pass this behavior runs in (h:38-41).
   *
   * @implemented
   * @returns {number} A ProcessPriority.
   * @carbon
   */
  GetProcessPriority()
  {
    return ProcessPriority.LEAST_PRIORITY;
  }

  /**
   * The name BehaviorGroup.GetBehaviorByName matches (h:43-46).
   *
   * @implemented
   * @returns {string}
   * @carbon
   */
  GetBehaviorName()
  {
    return "unnamed";
  }

  /**
   * Clears behavior state; used by Formation (h:49-51).
   *
   * @implemented
   * @carbon
   */
  Reset()
  {
  }

  /**
   * Applies this behavior's force to each agent's acceleration and returns (position, force) pairs per agent (h:53-54).
   *
   * @abstract
   * @param {Array} _agents - DroneAgent records
   * @param {Array|null} _scratchData - this behavior's per-agent records
   * @param {number} _deltaTime
   * @param {object} _group - the owning BehaviorGroup
   * @param {object} _system - the owning EveChildBehaviorSystem
   * @param {Array} _dronesInSearchRadius - per-agent neighbours within the search radius
   * @returns {Array}
   * @carbon
   */
  CalculateBehavior(_agents, _scratchData, _deltaTime, _group, _system, _dronesInSearchRadius)
  {
  }

  /**
   * Debug-renderer options; none by default (h:57-59).
   *
   * @param {Set<string>} _options The caller's option set; unused.
   * @implemented
   * @carbon
   */
  GetDebugOptions(_options)
  {
  }

  /**
   * Debug drawing; nothing by default (h:60-62).
   *
   * @param {object} _renderer The debug renderer; unused.
   * @param {Array} _agents The group's agents; unused.
   * @param {mat4} _parentWorldLocation The parent's world transform; unused.
   * @implemented
   * @carbon
   */
  RenderDebugInfo(_renderer, _agents, _parentWorldLocation)
  {
  }

  /**
   * The neighbour search radius the group gathers for this behavior; -1 when it ignores other agents (h:64-69).
   *
   * @implemented
   * @returns {number}
   * @carbon
   */
  GetBehaviorSearchRadius()
  {
    return -1;
  }

  /**
   * Lets another behavior switch this one on or off (h:71-74).
   *
   * @implemented
   * @param {boolean} _state
   * @carbon
   */
  UpdateState(_state)
  {
  }
}

meta.decorateMethod(IBehavior, "CalculateBehavior", meta.abstract);

// States: the defaults are IBehavior.h:29-73 (CalculateBehavior is pure virtual and stays abstract above).

be.interface({
  name: "IBehavior",
  inherit: [ IRoot ]
})(IBehavior);
