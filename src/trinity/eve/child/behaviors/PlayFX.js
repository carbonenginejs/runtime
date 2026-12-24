import { BeClasses } from "#exposure/registry";
import { exposure as be } from "#be";
import { BlueList, IListNotify, BlueClasses } from "#blue";
import { BLUELISTEVENT } from "#consts/blue";
import { IEveFiringEffectElement } from "../../IEveFiringEffectElement.js";
// Source: trinity/trinity/Eve/SpaceObject/Children/Behaviors/PlayFX.h
//   trinity/trinity/Eve/SpaceObject/Children/Behaviors/PlayFX.cpp
// Hand-maintained from Carbon source, promoted out of generated intake.
import { IBehavior } from "./IBehavior.js";
import { type } from "#schema";
import { blue } from "#blue";
import { EveEntity } from "../../EveEntity.js";
import { TelemetryZone } from "../../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../../global/statistics/trinityTelemetryCategory.js";
import { vec3 } from "#math/vec3";

// Module scratch for the per-agent loop (behavior updates run sequentially).
const OFFSET_EFFECT = vec3.create();
const OFFSET_EFFECT_WS = vec3.create();
const AGENT_TARGET_WS = vec3.create();
const NO_FORCES = [];

/** A steering-group behaviour that clones, aims, and starts or stops a firing effect on each drone as it arrives at and departs from its target. */
@be.define({
  name: "PlayFX",
  // Clones of firingEffect, one per agent, held by this list alone (PlayFX.cpp:290-293).
  boundaries: [
    "generatedFiringEffects"
  ],
  // PlayFX.h:28-31: the C++ base list, in Carbon's order.
  inherit: [ IBehavior, IListNotify, EveEntity ],
  // PlayFX_Blue.cpp:12-24, in Carbon's order.
  interfaces: [ IBehavior, IListNotify, EveEntity ],
  members: [
    [ be.ATTR_CHOOSER, "behaviorPriority", be.READWRITE | be.PERSIST | be.NOTIFY | be.ENUM, "trinity.IBehavior.ProcessPriority" ],
    [ be.ATTR, "enabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "behaviorWeight", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sec", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "firingEffect", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "generatedFiringEffects", be.READ ]
  ]
})
export class PlayFX extends IBehavior
{
  // Inherited from EveEntity (EveEntity.h:58-61)

  /** m_registry (EveComponentRegistry*) - runtime-only. */
  registry = null;

  /** m_componentIndexLookup (std::vector<std::pair<uint32_t, uint32_t>>) - runtime-only. */
  _componentIndexLookup = new Map();

  /** m_indexInRegistry (size_t) - runtime-only. */
  indexInRegistry = -1;

  /**
   * Carbon PlayFX.cpp:166-200 maintains firing-effect registry membership.
   * Carbon declaration: PlayFX::OnListModified (trinity/trinity/Eve/SpaceObject/Children/Behaviors/PlayFX.h:62).
   *
   * @param {number} event BLUELISTEVENT bits describing the change.
   * @param {number} [_key] List key of the change; unused.
   * @param {number} [_key2] Second list key of the change; unused.
   * @param {*} [value] The inserted or removed firing effect.
   * @param {BlueList|null} [list] The list that changed; only generatedFiringEffects is handled.
   * @implemented
   * @carbon
   */
  OnListModified(event, _key = 0, _key2 = 0, value = null, list = null)
  {
    if (list !== this.generatedFiringEffects || (event & BLUELISTEVENT.BELIST_LOADING) || !this.IsInRegistry()) return;
    const registry = this.GetComponentRegistry();
    switch (event & BLUELISTEVENT.BELIST_EVENTMASK)
    {
      case BLUELISTEVENT.BELIST_INSERTED:
      {
        const entity = value ? BeClasses.QueryThisInterface(value, EveEntity, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
        if (entity) entity.Register(registry);
        break;
      }
      case BLUELISTEVENT.BELIST_REMOVED:
      {
        const entity = value ? BeClasses.QueryThisInterface(value, EveEntity, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
        if (entity) entity.UnRegister(registry);
        break;
      }
      case BLUELISTEVENT.BELIST_UNLOADSTART:
        for (let i = 0; i < list.length; i++)
        {
          const item = list[i];
          const entity = item ? BeClasses.QueryThisInterface(item, EveEntity, item.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
          if (entity) entity.UnRegister(registry);
        }
        break;
    }
  }

  /**
   * Installs Carbon's constructor-owned list observers.
   */
  constructor()
  {
    super();
    this.generatedFiringEffects.SetNotify(this);
  }


  /**
   * m_priority (int32_t) [READWRITE, PERSIST, NOTIFY, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObject/Children/Behaviors/PlayFX_Blue.cpp:18); chooser BehaviorPriorityChooser (trinity/trinity/Eve/SpaceObject/Children/Behaviors/Allign_Blue.cpp:8).
   */
  @type.int32
  @type.enum("trinity.IBehavior.ProcessPriority")
  behaviorPriority = 0;

  /** m_behaviorWeight (float) [READWRITE, PERSIST] */
  @type.float32
  behaviorWeight = 20;

  /** m_firingEffect (IEveFiringEffectElementPtr) [READWRITE, PERSIST] */
  @type.object.ref("IEveFiringEffectElement")
  firingEffect = null;

  /** m_firingEffects (PIEveFiringEffectElementVector) [READ] */
  @type.list("IEveFiringEffectElement")
  generatedFiringEffects = new BlueList();

  /** m_sec (int32_t) [READWRITE, PERSIST] */
  @type.int32
  sec = 1;

  /** m_enabled (bool) [READWRITE, PERSIST] */
  @type.boolean
  enabled = true;

  // Carbon m_count/m_stop runtime state.
  /** @carbon */
  _count = 0;

  /** @carbon */
  _stop = false;

  /**
   * Carbon PlayFX::GetProcessPriority (cpp:25-28).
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
   * Carbon PlayFX::GetBehaviorName (cpp:30-33).
   *
   * @implemented
   * @carbon
   */
  GetBehaviorName()
  {
    return "PlayFX";
  }

  /**
   * Per-agent scratch record count (Carbon sizeof(PlayFXData)).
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
   * Fresh per-agent scratch record (Carbon PlayFXData placement init).
   *
   * @returns {{effectPlaying: boolean, droneArrived: boolean, oldTarget: vec3}} A fresh scratch record.
   * @adapted Carbon initializes caller-provided raw memory; the JS port returns the fresh
   *   record instead.
   * @carbon
   */
  InitializeScratch()
  {
    return {
      effectPlaying: false,
      droneArrived: false,
      oldTarget: vec3.create()
    };
  }

  /**
   * Carbon IBehavior::UpdateState override (h:55-58).
   *
   * @param {boolean} state Whether the effects are stopped.
   * @implemented
   * @carbon
   */
  UpdateState(state)
  {
    this._stop = !!state;
  }

  /**
   * Drives one cloned firing effect per agent: starts firing when the agent
   * arrives (agent.playFX), aims it in world space, and stops it after m_sec
   * seconds (Carbon CalculateBehavior, cpp:45-139). Generated effects are
   * required receivers; only the authored template is nullable.
   *
   * @adapted JavaScript scratch records replace the native scratch-data pointer;
   *   an absent scratch record has no agent state to update.
   * @param {Array} agents - DroneAgent records
   * @param {Array} scratchData - per-agent PlayFXData records
   * @param {number} _deltaTime
   * @param {Object} group - owning BehaviorGroup
   * @param {Object} system - owning EveChildBehaviorSystem
   * @param {Array} _dronesInSearchRadius - unused
   * @returns {Array} empty (as Carbon)
   * @carbon
   */
  CalculateBehavior(agents, scratchData, _deltaTime, group, system, _dronesInSearchRadius)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "PlayFX::CalculateBehavior");
    try
    {
      if (this.behaviorWeight <= 0 || !this.enabled)
      {
        const generatedFiringEffects = this.generatedFiringEffects;
        for (let i = 0; i < generatedFiringEffects.length; i++)
        {
          const fx = generatedFiringEffects[i];
          fx.StopFiring();
        }
        return NO_FORCES;
      }

      if (this.firingEffect === null)
      {
        return NO_FORCES;
      }

      // If the drone count is 0 the count is not updated so this is needed
      if (this.generatedFiringEffects.length === 0)
      {
        this._count = 0;
      }

      if (this._count !== agents.length)
      {
        this._CheckCount(agents.length);
      }

      const worldTransform = system.GetWorldTransform();
      const limit = Math.min(agents.length, this.generatedFiringEffects.length);

      // This behavior activates when the drone has arrived near its locator
      for (let c = 0; c < limit; c++)
      {
        const agent = agents[c];
        const firingEffect = this.generatedFiringEffects[c];
        const data = scratchData[c];

        if (this._stop)
        {
          data.droneArrived = false;
        }

        // Make sure the effect isn't showing when loading everything up
        if (data.droneArrived === false)
        {
          firingEffect.SetDisplay(false);
        }

        // Drone has arrived at its target so play the effect
        if (agent.playFX && !data.effectPlaying)
        {
          if (data.droneArrived === false)
          {
            data.droneArrived = true;
            firingEffect.SetDisplay(true);
          }

          firingEffect.StartFiring(0);
          data.effectPlaying = true;
        }

        vec3.normalize(OFFSET_EFFECT, agent.targetDirection);
        vec3.scale(OFFSET_EFFECT, OFFSET_EFFECT, group.GetBoundingSphereRadius());
        vec3.add(OFFSET_EFFECT, OFFSET_EFFECT, agent.position);

        // Set the effect's pos to world space
        vec3.transformMat4(OFFSET_EFFECT_WS, OFFSET_EFFECT, worldTransform);

        // Without this the drone would start shooting at the new target because
        // of the cooldown of the effect
        if (vec3.squaredLength(data.oldTarget) !== 0)
        {
          firingEffect.SetFiringTransform(OFFSET_EFFECT_WS, data.oldTarget);
        }

        if (data.effectPlaying)
        {
          vec3.transformMat4(AGENT_TARGET_WS, agent.target, worldTransform);
          firingEffect.SetFiringTransform(OFFSET_EFFECT_WS, AGENT_TARGET_WS);

          // PlayFX.cpp:125-128: Be::Time ticks against m_sec seconds.
          const diff = blue.os.GetActualTime() - agent.fxStartTime;
          const duration = this.sec * 10000000;
          if (diff > duration)
          {
            firingEffect.StopFiring();
            data.effectPlaying = false;
            agent.playFX = false;
            vec3.copy(data.oldTarget, AGENT_TARGET_WS);
            vec3.set(agent.target, 0, 0, 0);
          }
        }
      }

      return NO_FORCES;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon PlayFX::UpdateAsyncronous (cpp:141-148).
   *
   * @param {object} updateContext Scene-wide EveUpdateContext, passed to each generated effect.
   * @param {mat4} parentTransform The parent's world transform, passed to each effect's visibility update.
   * @implemented
   * @carbon
   */
  UpdateAsyncronous(updateContext, parentTransform)
  {
    const generatedFiringEffects = this.generatedFiringEffects;
    for (let i = 0; i < generatedFiringEffects.length; i++)
    {
      const fx = generatedFiringEffects[i];
      fx.UpdateEffectAsync(updateContext);
      fx.UpdateVisibility(updateContext, parentTransform);
    }
  }

  /**
   * Carbon PlayFX::UpdateSyncronous (cpp:150-156).
   *
   * @param {object} updateContext Scene-wide EveUpdateContext, passed to each generated effect.
   * @implemented
   * @carbon
   */
  UpdateSyncronous(updateContext)
  {
    const generatedFiringEffects = this.generatedFiringEffects;
    for (let i = 0; i < generatedFiringEffects.length; i++)
    {
      const fx = generatedFiringEffects[i];
      fx.UpdateEffectSync(updateContext);
    }
  }

  /**
   * Carbon PlayFX::GetRenderables (cpp:158-164).
   *
   * @param {Array} renderables Receives each generated effect's renderables.
   * @returns {Array} The same renderables array.
   * @implemented
   * @carbon
   */
  GetRenderables(renderables)
  {
    const generatedFiringEffects = this.generatedFiringEffects;
    for (let i = 0; i < generatedFiringEffects.length; i++)
    {
      const fx = generatedFiringEffects[i];
      fx.GetRenderables(renderables);
    }
    return renderables;
  }

  /**
   * Carbon PlayFX::RegisterComponents (cpp:202-215).
   *
   * @implemented
   * @carbon
   */
  RegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry)
    {
      const generatedFiringEffects = this.generatedFiringEffects;
      for (let i = 0; i < generatedFiringEffects.length; i++)
      {
        const fx = generatedFiringEffects[i];
        const entity = fx ? BeClasses.QueryThisInterface(fx, EveEntity, fx.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
        if (entity) entity.Register(registry);
      }
    }
  }

  /**
   * Carbon PlayFX::UnRegisterComponents (cpp:217-230).
   *
   * @implemented
   * @carbon
   */
  UnRegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry)
    {
      const generatedFiringEffects = this.generatedFiringEffects;
      for (let i = 0; i < generatedFiringEffects.length; i++)
      {
        const fx = generatedFiringEffects[i];
        const entity = fx ? BeClasses.QueryThisInterface(fx, EveEntity, fx.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
        if (entity) entity.UnRegister(registry);
      }
    }
  }

  /**
   * Carbon PlayFX::RegisterWithQuadRenderer (PlayFX.cpp:239-245): every firing effect registers its quads.
   *
   * @implemented
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer.
   * @returns {void}
   * @carbon
   */
  RegisterWithQuadRenderer(quadRenderer)
  {
    const generatedFiringEffects = this.generatedFiringEffects;
    for (let i = 0; i < generatedFiringEffects.length; i++)
    {
      const fx = generatedFiringEffects[i];
      fx.RegisterWithQuadRenderer(quadRenderer);
    }
  }

  /**
   * Carbon PlayFX::AddQuadsToQuadRenderer (PlayFX.cpp:253-259): every firing effect submits its quads.
   *
   * @implemented
   * @param {TriFrustum} frustum The view frustum.
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer.
   * @returns {void}
   * @carbon
   */
  AddQuadsToQuadRenderer(frustum, quadRenderer)
  {
    for (let i = 0; i < this.generatedFiringEffects.length; i++)
    {
      this.generatedFiringEffects[i].AddQuadsToQuadRenderer(frustum, quadRenderer);
    }
  }

  /**
   * Grows or shrinks the firing-effect list (PlayFX.cpp:262-300). Carbon uses
   * BeClasses->CloneTo, represented by blue.classes.CloneTo, rather than a
   * method on the authored effect. A failed clone leaves the count unchanged.
   * Adapted: CloneTo returns the copy or null instead of bool plus an out pointer.
   *
   * @param {number} agentSize The agent count the effect list is grown or shrunk to.
   * @carbon
   */
  _CheckCount(agentSize)
  {
    if (this._count > agentSize)
    {
      const diff = this._count - agentSize;
      for (let i = 0; i < diff; i++)
      {
        // The last holder in Carbon (cpp:270), so the copy ends.
        this.generatedFiringEffects.DestructItem(this.generatedFiringEffects[this.generatedFiringEffects.length - 1]);
      }
      this._count = agentSize;
    }
    else if (agentSize > this._count)
    {
      if (this.firingEffect === null)
      {
        return;
      }

      const diff = agentSize - this._count;
      for (let i = 0; i < diff; i++)
      {
        const newFx = blue.classes.CloneTo(this.firingEffect, null);
        if (!newFx)
        {
          return;
        }
        this.generatedFiringEffects.push(newFx);
      }
      this._count = agentSize;
    }
  }


  /**
   * Whether this entity currently belongs to a component registry.
   *
   * @implemented
   * @returns {boolean} True while registered.
   * @carbon
   * @delegates EveEntity#IsInRegistry
   */
  IsInRegistry()
  {
    return EveEntity.prototype.IsInRegistry.call(this);
  }

  /**
   * Joins a component registry, leaving the previous one first.
   *
   * @implemented
   * @param {EveComponentRegistry|null} registry The registry to join.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#Register
   */
  Register(registry)
  {
    return EveEntity.prototype.Register.call(this, registry);
  }

  /**
   * Leaves the given registry when it is the one this entity is in.
   *
   * @implemented
   * @param {EveComponentRegistry|null} registry The registry to leave.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#UnRegister
   */
  UnRegister(registry)
  {
    return EveEntity.prototype.UnRegister.call(this, registry);
  }

  /**
   * Asks the current registry to re-evaluate this entity's components.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates EveEntity#ReRegister
   */
  ReRegister()
  {
    return EveEntity.prototype.ReRegister.call(this);
  }

  /**
   * The registry this entity belongs to, or null.
   *
   * @implemented
   * @returns {EveComponentRegistry|null} The registry.
   * @carbon
   * @delegates EveEntity#GetComponentRegistry
   */
  GetComponentRegistry()
  {
    return EveEntity.prototype.GetComponentRegistry.call(this);
  }

  /**
   * The registry slot index recorded for a component bit.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @returns {number|undefined} The slot index, or undefined.
   * @carbon
   * @delegates EveEntity#GetComponentIndex
   */
  GetComponentIndex(componentBit)
  {
    return EveEntity.prototype.GetComponentIndex.call(this, componentBit);
  }

  /**
   * Records the slot index a registry assigned for a component bit.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @param {number} index The slot index.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#SetComponentState
   */
  SetComponentState(componentBit, index)
  {
    return EveEntity.prototype.SetComponentState.call(this, componentBit, index);
  }

  /**
   * Drops the recorded slot index for a component bit.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#RemoveComponentState
   */
  RemoveComponentState(componentBit)
  {
    return EveEntity.prototype.RemoveComponentState.call(this, componentBit);
  }
}
