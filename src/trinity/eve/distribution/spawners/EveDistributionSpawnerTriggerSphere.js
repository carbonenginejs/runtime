import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
// Source: trinity/trinity/Eve/SpaceObject/Utils/EveDistributionMethods/DistributionSpawners/EveDistributionSpawnerTriggerSphere.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { meta, type } from "#schema";
import { IEveDistributionSpawner } from "./IEveDistributionSpawner.js";
import { vec3 } from "#math/vec3";

/** Triggers pooled placements in the order reached by a timed sphere expansion. */
@be.define({
  name: "EveDistributionSpawnerTriggerSphere",
  // EveDistributionSpawnerTriggerSphere.h:6-7: the C++ base list, in Carbon's order.
  inherit: [ IEveDistributionSpawner ],
  // EveDistributionSpawnerTriggerSphere_Blue.cpp:10-19, in Carbon's order.
  interfaces: [ IEveDistributionSpawner ],
  members: [
    [ be.ATTR, "playDuration", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "triggerChance", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "delayBeforeActivation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "startSequenceAtFirstTrigger", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "reverseSphereAnimation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sphereOffset", be.READWRITE | be.PERSIST ]
  ]
})
@meta.ui({
  icon: "globe"
})
export class EveDistributionSpawnerTriggerSphere extends IEveDistributionSpawner
{

  /** @carbon */
  _distSortedIndexes = [];

  /** @carbon */
  _currentPlayTime = 0;

  /** @carbon */
  _currentTrigger = 0;

  /** m_triggerChance (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    min: 0,
    max: 1
  })
  triggerChance = 1;

  /** m_startSequenceAtFirstTrigger (bool) [READWRITE, PERSIST] */
  @type.boolean
  startSequenceAtFirstTrigger = true;

  /** m_sphereOffset (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  sphereOffset = vec3.create();

  /** m_playDuration (float) [READWRITE, PERSIST] */
  @type.float32
  playDuration = 1;

  /** m_delayBeforeActivation (float) [READWRITE, PERSIST] */
  @type.float32
  delayBeforeActivation = 0;

  /** m_reverseSphereAnimation (bool) [READWRITE, PERSIST] */
  @type.boolean
  reverseSphereAnimation = false;

  /**
   * Sorts the pooled placements by their distance from the sphere offset and
   * normalizes those distances into the 0..1 expansion order the update walks,
   * then restarts.
   *
   * @implemented
   * @carbon
   * @param {Array<InitialPlacement>} placements The pooled placements to sort; nothing happens when it is empty.
   */
  Reset(placements)
  {
    if (placements.length === 0)
    {
      return;
    }

    this._distSortedIndexes.length = 0;
    for (let i = 0; i < placements.length; i++)
    {
      const placement = placements[i];
      const distance = vec3.distance(placement.placement.initialTranslation, this.sphereOffset);
      this._distSortedIndexes.push([distance, placement.placement.uniqueID]);
    }
    this._distSortedIndexes.sort((a, b) => a[0] - b[0]);

    const minimumDistance = this.startSequenceAtFirstTrigger ? this._distSortedIndexes[0][0] : 0;
    const maximumDistance = Math.max(1, this._distSortedIndexes.at(-1)[0] - minimumDistance);
    for (let j = 0; j < this._distSortedIndexes.length; j++)
    {
      const trigger = this._distSortedIndexes[j];
      trigger[0] = (trigger[0] - minimumDistance) / maximumDistance;
    }
    this.Restart();
  }

  /**
   * Rewinds the expansion to its first placement, or its last when the animation
   * is reversed, and clears the play time.
   *
   * @implemented
   * @carbon
   */
  Restart()
  {
    this._currentTrigger = this.reverseSphereAnimation ? this._distSortedIndexes.length - 1 : 0;
    this._currentPlayTime = 0;
  }

  /**
   * Advances the play time and triggers every placement the expanding sphere has
   * reached, each subject to triggerChance, ending once the sorted order is
   * exhausted or the play duration elapses.
   *
   * Carbon EveDistributionSpawnerTriggerSphere::UpdateSyncronous (cpp:54-103).
   *
   * Fix (EveDistributionSpawnerTriggerSphere.cpp:72, :88; Carbon known defect CE-404): Carbon indexes the sorted list
   * without testing it, so a spawner whose placements were empty at Reset reads past its empty list; the port returns
   * early for an empty list.
   *
   * @adapted fixes Carbon known defect CE-404: an empty sorted list updates nothing.
   * @carbon
   * @param {EveUpdateContext} updateContext Supplies the frame delta time.
   * @param {EveChildUpdateParams} _params The child update parameters; unused.
   * @param {EveBaseDistributionMethod} owner The owning distribution, told which entities to trigger by id.
   */
  UpdateSyncronous(updateContext, _params, owner)
  {
    if (this._distSortedIndexes.length === 0
      || this._currentPlayTime >= this.playDuration + this.delayBeforeActivation)
    {
      return;
    }

    this._currentPlayTime += updateContext.GetDeltaT();
    if (this._currentPlayTime < this.delayBeforeActivation)
    {
      return;
    }

    const normalizedPlayTime = (this._currentPlayTime - this.delayBeforeActivation)
      / Math.max(0.01, this.playDuration);
    if (!this.reverseSphereAnimation)
    {
      while (normalizedPlayTime > this._distSortedIndexes[this._currentTrigger][0])
      {
        if (carbonRandom.triRand() < this.triggerChance)
        {
          owner.TriggerEntityByID(this._distSortedIndexes[this._currentTrigger][1]);
        }
        this._currentTrigger++;
        if (this._currentTrigger >= this._distSortedIndexes.length)
        {
          this._currentPlayTime = this.playDuration + this.delayBeforeActivation;
          break;
        }
      }
    }
    else
    {
      while (1 - normalizedPlayTime < this._distSortedIndexes[this._currentTrigger][0])
      {
        if (carbonRandom.triRand() < this.triggerChance)
        {
          owner.TriggerEntityByID(this._distSortedIndexes[this._currentTrigger][1]);
        }
        if (this._currentTrigger === 0)
        {
          this._currentPlayTime = this.playDuration + this.delayBeforeActivation;
          break;
        }
        this._currentTrigger--;
      }
    }
  }

  /**
   * Ignores controller variables; the expansion is purely time-driven.
   *
   * @implemented
   * @param {string} _name The controller variable name; ignored.
   * @param {number} _value The controller variable value; ignored.
   */
  SetControllerVariable(_name, _value)
  {
  }

}
