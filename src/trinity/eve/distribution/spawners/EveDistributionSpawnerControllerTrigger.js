// Source: trinity/trinity/Eve/SpaceObject/Utils/EveDistributionMethods/DistributionSpawners/EveDistributionSpawnerControllerTrigger.h
import { exposure as be } from "#be";
import { IsMatch, BlueList } from "#blue";
import { INotify } from "#exposure/interfaces/INotify";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { meta, type } from "#schema";
import { IEveDistributionSpawner } from "./IEveDistributionSpawner.js";

/** Gates a nested set of distribution spawners from a named controller variable. */
@be.define({
  name: "EveDistributionSpawnerControllerTrigger",
  // EveDistributionSpawnerControllerTrigger.h:9-11: the C++ base list, in Carbon's order.
  inherit: [ IEveDistributionSpawner, INotify ],
  // EveDistributionSpawnerControllerTrigger_Blue.cpp:10-21, in Carbon's order.
  interfaces: [ IEveDistributionSpawner, INotify ],
  members: [
    [ be.ATTR, "variableName", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "value", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "invertTrigger", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "restartOnReceivingValue", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "isActive", be.READ ],
    [ be.ATTR, "spawners", be.READ | be.PERSIST ]
  ]
})
@meta.ui({
  icon: "computer-classic"
})
export class EveDistributionSpawnerControllerTrigger extends IEveDistributionSpawner
{

  /** m_variableName (std::string) [READWRITE, PERSIST] */
  @type.string
  variableName = "";

  /** m_value (float) [READWRITE, PERSIST] */
  @type.float32
  value = 0;

  /** m_invertReceivedValue (bool) [READWRITE, PERSIST] */
  @type.boolean
  invertTrigger = false;

  /** m_isActive (bool) [READ] */
  @type.boolean
  isActive = false;

  /** m_distributionSpawners (PIEveDistributionSpawnerVector) [READ, PERSIST] */
  @type.list("IEveDistributionSpawner")
  spawners = new BlueList();

  /** m_restartOnReceivingValue (bool) [READWRITE, PERSIST] */
  @type.boolean
  restartOnReceivingValue = false;

  /**
   * Restarts the wrapped spawners; the placement pool is not used by this
   * trigger.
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
   * Restarts every wrapped spawner, leaving the active state untouched.
   *
   * @implemented
   * @carbon
   */
  Restart()
  {
    for (let i = 0; i < this.spawners.length; i++)
    {
      const spawner = this.spawners[i];
      spawner.Restart();
    }
  }

  /**
   * Re-evaluates the active state when the `value` property is written directly
   * rather than through a controller.
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {string} name The changed member's name.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(name)
  {
    if (IsMatch(name, "value"))
    {
      this._applyValue();
    }
    return true;
  }

  /**
   * Ticks the wrapped spawners only while the trigger is active.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext Passed on to the wrapped spawners.
   * @param {EveChildUpdateParams} params Passed on to the wrapped spawners.
   * @param {EveBaseDistributionMethod} owner The owning distribution, passed on to the wrapped spawners.
   */
  UpdateSyncronous(updateContext, params, owner)
  {
    if (!this.isActive)
    {
      return;
    }

    for (let i = 0; i < this.spawners.length; i++)
    {
      const spawner = this.spawners[i];
      spawner.UpdateSyncronous(updateContext, params, owner);
    }
  }

  /**
   * Adopts the value when the name matches this trigger's variable and
   * re-evaluates the active state; other names are ignored.
   *
   * @implemented
   * @carbon
   * @param {string} name The controller variable name, compared against variableName.
   * @param {number} value The value adopted when the name matches.
   */
  SetControllerVariable(name, value)
  {
    if (this.variableName !== name)
    {
      return;
    }

    this.value = value;
    this._applyValue();
  }

  /**
   * Recomputes the active flag from the current value, inverted when
   * invertTrigger is set, after optionally restarting the wrapped spawners.
   */
  _applyValue()
  {
    if (this.restartOnReceivingValue)
    {
      this.Restart();
    }
    this.isActive = this.invertTrigger ? 1 - this.value > 0 : this.value > 0;
  }

}

// Exact native Blue exposure: only these identities participate in loading.
