import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
// Source: trinity/trinity/Eve/SpaceObject/Utils/EveDistributionMethods/DistributionSpawners/EveDistributionSpawnerInterval.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { meta, type } from "#schema";
import { IEveDistributionSpawner } from "./IEveDistributionSpawner.js";

/** Spawns distribution entities at configurable, optionally randomized intervals for a bounded or unlimited repeat count. */
@be.define({
  name: "EveDistributionSpawnerInterval",
  // EveDistributionSpawnerInterval.h:8-9: the C++ base list, in Carbon's order.
  inherit: [ IEveDistributionSpawner ],
  // EveDistributionSpawnerInterval_Blue.cpp:9-17, in Carbon's order.
  interfaces: [ IEveDistributionSpawner ],
  members: [
    [ be.ATTR, "delayBeforeInitialSpawn", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "numberOfRepeats", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "useRandomStartOffset", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "delayBetweenRepeats", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxRandomizedIntervalDelta", be.READWRITE | be.PERSIST ]
  ]
})
@meta.ui({
  icon: "clock-rotate-left"
})
export class EveDistributionSpawnerInterval extends IEveDistributionSpawner
{

  /** @carbon */
  _localTimer = 0;

  /** @carbon */
  _numTriggered = 0;

  /** m_delayBetweenRepeats (float) [READWRITE, PERSIST] */
  @type.float32
  delayBetweenRepeats = 1;

  /** m_numberOfTriggers (uint32_t) [READWRITE, PERSIST] */
  @type.uint32
  numberOfRepeats = 0;

  /** m_useRandomStartOffset (bool) [READWRITE, PERSIST] */
  @type.boolean
  useRandomStartOffset = true;

  /** m_maxRandomizedIntervalDelta (float) [READWRITE, PERSIST] */
  @type.float32
  maxRandomizedIntervalDelta = 0;

  /** m_delayBeforeInitialSpawn (float) [READWRITE, PERSIST] */
  @type.float32
  delayBeforeInitialSpawn = 0;

  /**
   * Restarts the interval timer; the placement pool is not used by this spawner.
   *
   * @implemented
   * @carbon
   * @param {Array<InitialPlacement>} _placements The pooled placements; unused.
   */
  Reset(_placements)
  {
    this.Restart();
  }

  /**
   * Rearms the interval and clears the repeat count, optionally starting at a
   * random point inside one interval and backing the timer off by the initial
   * spawn delay.
   *
   * @implemented
   * @carbon
   */
  Restart()
  {
    this._localTimer = this.useRandomStartOffset ? carbonRandom.triRand() * this.delayBetweenRepeats : 0;
    this._localTimer -= this.delayBeforeInitialSpawn;
    this._numTriggered = 0;
  }

  /**
   * Spawns one entity each time the timer passes the repeat delay, up to
   * numberOfRepeats (unlimited when it is zero), reseeding the timer with a
   * randomized interval delta.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext Supplies the frame delta time.
   * @param {EveChildUpdateParams} _params The child update parameters; unused.
   * @param {EveBaseDistributionMethod} owner The owning distribution, told to spawn one entity per interval.
   */
  UpdateSyncronous(updateContext, _params, owner)
  {
    if (this.numberOfRepeats !== 0 && this._numTriggered >= this.numberOfRepeats)
    {
      return;
    }

    this._localTimer += updateContext.GetDeltaT();
    if (this._localTimer > this.delayBetweenRepeats)
    {
      owner.AddEntities(1);
      this._numTriggered++;
      this._localTimer = this.maxRandomizedIntervalDelta
        - 2 * carbonRandom.triRand() * this.maxRandomizedIntervalDelta;
    }
  }

  /**
   * Ignores controller variables; the interval is purely time-driven.
   *
   * @implemented
   * @param {string} _name The controller variable name; ignored.
   * @param {number} _value The controller variable value; ignored.
   */
  SetControllerVariable(_name, _value)
  {
  }

}
