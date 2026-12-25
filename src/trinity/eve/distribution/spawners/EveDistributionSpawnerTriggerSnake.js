import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
// Source: trinity/trinity/Eve/SpaceObject/Utils/EveDistributionMethods/DistributionSpawners/EveDistributionSpawnerTriggerSnake.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { vec3 } from "#math/vec3";
import { meta, type } from "#schema";
import { IEveDistributionSpawner } from "./IEveDistributionSpawner.js";

/** Triggers a timed chain of nearby free placements, walking forward from each previously reached destination. */
@be.define({
  name: "EveDistributionSpawnerTriggerSnake",
  // EveDistributionSpawnerTriggerSnake.h:8-9: the C++ base list, in Carbon's order.
  inherit: [ IEveDistributionSpawner ],
  // EveDistributionSpawnerTriggerSnake_Blue.cpp:10-19, in Carbon's order.
  interfaces: [ IEveDistributionSpawner ],
  members: [
    [ be.ATTR, "totalDestinations", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "destinationsReached", be.READ ],
    [ be.ATTR, "minBaseTimeBetweenTriggers", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxBaseTimeBetweenTriggers", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "distanceToTravelTimeMultiplier", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "travelProgress", be.READ ]
  ]
})
@meta.ui({
  icon: "snake"
})
export class EveDistributionSpawnerTriggerSnake extends IEveDistributionSpawner
{

  /** @carbon */
  _activeTargetUniqueID = 0;

  /** @carbon */
  _targetPoint = vec3.create();

  /** @carbon */
  _lastTarget = vec3.create();

  /** @carbon */
  _currentTravelTime = 0;

  /** @carbon */
  _travelDurationToNextPoint = 1;

  /** m_minTimeBetweenTriggers (float) [READWRITE, PERSIST] */
  @type.float32
  minBaseTimeBetweenTriggers = 1;

  /** m_maxTimeBetweenTriggers (float) [READWRITE, PERSIST] */
  @type.float32
  maxBaseTimeBetweenTriggers = 1;

  /** m_travelProgress (float) [READ] */
  @type.float32
  travelProgress = 1;

  /** m_numDestinationsReached (int32_t) [READ] */
  @type.int32
  destinationsReached = 0;

  /** m_totalDestinations (int32_t) [READWRITE, PERSIST] */
  @type.int32
  totalDestinations = 5;

  /** m_distanceToTravelTimeMultiplier (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    min: 0,
    max: 10
  })
  distanceToTravelTimeMultiplier = 0;

  /**
   * Picks a random pooled placement as the first target of the walk and
   * restarts.
   *
   * @implemented
   * @carbon
   * @param {Array<InitialPlacement>} placements The pooled placements, one of which becomes the first target; nothing happens when it is empty.
   */
  Reset(placements)
  {
    if (placements.length === 0)
    {
      return;
    }

    const index = carbonRandom.triRandInt(placements.length);
    const placement = placements[index].placement;
    vec3.copy(this._targetPoint, placement.initialTranslation);
    vec3.copy(this._lastTarget, this._targetPoint);
    this._activeTargetUniqueID = placement.uniqueID;
    this.Restart();
  }

  /**
   * Clears the travel timers and the destination count, leaving a zero travel
   * duration so the next update triggers the current target immediately.
   *
   * @implemented
   * @carbon
   */
  Restart()
  {
    this.destinationsReached = -1;
    this._currentTravelTime = 0;
    this._travelDurationToNextPoint = 0;
  }

  /**
   * Triggers the current target once its travel time is up, then hops to the
   * free placement nearest a point extrapolated past the last target, charging
   * extra travel time for the distance covered; stops after totalDestinations,
   * which -1 makes unlimited.
   *
   * @adapted JavaScript has no C rand(): carbonRandom.triFloatRandom01 supplies the 0..1 draw.
   * @carbon
   * @param {EveUpdateContext} updateContext Supplies the frame delta time.
   * @param {EveChildUpdateParams} _params The child update parameters; unused.
   * @param {EveBaseDistributionMethod} owner The owning distribution, told which entity to trigger and asked for the nearest free placement.
   */
  UpdateSyncronous(updateContext, _params, owner)
  {
    if (this.destinationsReached >= this.totalDestinations && this.totalDestinations !== -1)
    {
      return;
    }

    this._currentTravelTime += updateContext.GetDeltaT();
    this.travelProgress = this._travelDurationToNextPoint > 0
      ? this._currentTravelTime / this._travelDurationToNextPoint
      : 1;

    if (this.travelProgress < 1)
    {
      return;
    }

    owner.TriggerEntityByID(this._activeTargetUniqueID);
    this._currentTravelTime = 0;
    this.travelProgress = 0;
    this.destinationsReached++;
    this._travelDurationToNextPoint = this.minBaseTimeBetweenTriggers
      + (this.maxBaseTimeBetweenTriggers - this.minBaseTimeBetweenTriggers) * carbonRandom.triFloatRandom01();

    const searchPoint = vec3.lerp(vec3.create(), this._lastTarget, this._targetPoint, 1.3);
    const closestPlacement = owner.GetClosestFreePlacement(searchPoint);
    if (closestPlacement === -1)
    {
      return;
    }

    const placement = owner.GetInitialPlacementData(closestPlacement);
    if (placement)
    {
      vec3.copy(this._lastTarget, this._targetPoint);
      this._activeTargetUniqueID = placement.uniqueID;
      vec3.copy(this._targetPoint, placement.initialTranslation);
      this._travelDurationToNextPoint += vec3.distance(this._targetPoint, this._lastTarget)
        * this.distanceToTravelTimeMultiplier / 100;
    }
  }

  /**
   * Ignores controller variables; the walk is purely time-driven.
   *
   * @implemented
   * @param {string} _name The controller variable name; ignored.
   * @param {number} _value The controller variable value; ignored.
   */
  SetControllerVariable(_name, _value)
  {
  }

}
