// Source: trinity/trinity/Eve/SpaceObject/EveMobile.h
// Source: trinity/trinity/Eve/SpaceObject/EveMobile.cpp
import { exposure as be } from "#be";

import { mat4 } from "#math/mat4";
import { vec4 } from "#math/vec4";
import { IEveSpaceObject2ParentData } from "./IEveSpaceObject2ParentData.js";
import { vec3 } from "#math/vec3";
import { type } from "#schema";
import { blue, BlueClasses, BlueList } from "#blue";
import { IListNotify } from "#exposure/interfaces/IListNotify";
import { BLUELISTEVENT } from "#consts/blue";
import { IEveSpaceObject2 } from "../IEveSpaceObject2.js";
import { ITr2Renderable } from "../../core/ITr2Renderable.js";
import { EveEntity } from "../EveEntity.js";
import { EveTurretSet } from "../attachment/turrets/EveTurretSet.js";
import { EveSpaceObject2 } from "./EveSpaceObject2.js";


/**
 * A space object that carries turret sets, keeping each set bound to the hull
 * locators or animated bones it fires from and tracking how many of its turrets
 * are active.
 */
@be.define({
  name: "EveMobile",
  // EveMobile.h:20-21: the C++ base list, in Carbon's order.
  inherit: [ EveSpaceObject2 ],
  // EveMobile_Blue.cpp:10-30, in Carbon's order.
  interfaces: [ IEveSpaceObject2, ITr2Renderable, IListNotify ],
  members: [
    [ be.ATTR, "turretSets", be.READ | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "ActiveTurretCount", be.READ ],
    [ be.METHOD, "GetTurretLocatorIndex", be.WRAP ],
    [ be.METHOD, "GetTurretLocatorCount", be.WRAP ],
    [ be.METHOD, "RebuildTurretPositions", be.WRAP ]
  ],
  chainTo: EveSpaceObject2
})
export class EveMobile extends EveSpaceObject2
{

  /** m_turretSets (PEveTurretSetVector) [READ, PERSIST, NOTIFY] */
  @type.list("EveTurretSet")
  turretSets = new BlueList();

  /** m_activeTurretCount (unsigned int) [READ] */
  @type.uint32
  ActiveTurretCount = 0;

  /** Native stack ParentData retained on the JS owner for reuse. */
  _turretParentData = new IEveSpaceObject2ParentData();

  /** @carbon */
  _turretSetsLocatorInfo = [];
  /** @carbon */
  _turretLocatorCountingInfo = new Map();

  /**
   * Carbon EveMobile constructor (cpp:22).
   *
   * @implemented
   */
  constructor()
  {
    super();
    this.turretSets.SetNotify(this);
  }

  /**
   * Runs the base initialization, then seeds the turret locator counters from
   * the current locators and binds every turret set to them.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always true.
   */
  Initialize()
  {
    super.Initialize();
    this._ResetTurretLocatorCounter(true);
    this.RebuildTurretPositions();
    return true;
  }

  /**
   * Carbon EveMobile.cpp:206-211 prepares the base damage activation, then
   * multiplies shipData.y by the authored activationStrength. Recomputing the
   * base first prevents repeated frames from compounding the multiplication.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext The frame's update context.
   */
  PrepareShaderData(updateContext)
  {
    super.PrepareShaderData(updateContext);
    this.spaceObjectShipData[1] *= this.activationStrength;
  }

  /**
   * Forwards base list notification, then rebuilds and transfers mapped turret
   * registration on live insertion/removal; unload unregisters mapped entities.
   * Carbon EveMobile.cpp:56-100 keeps insertion independent of display.
   *
   * @implemented
   * @carbon
   * @param {number} event The list event flags.
   * @param {number} key The changed index.
   * @param {number} key2 The secondary index.
   * @param {*} value The inserted or removed item.
   * @param {BlueList} list The list that changed; turret-set changes are handled here.
   */
  OnListModified(event, key = 0, key2 = 0, value = null, list = null)
  {
    super.OnListModified(event, key, key2, value, list);
    if (event & BLUELISTEVENT.BELIST_LOADING) return;
    const action = event & BLUELISTEVENT.BELIST_EVENTMASK;
    if (action === BLUELISTEVENT.BELIST_INSERTED || action === BLUELISTEVENT.BELIST_REMOVED)
    {
      if (list !== this.turretSets || !value || blue.classes.QueryThisInterface(value, EveTurretSet, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) === null) return;
      this.RebuildTurretPositions();
      if (action === BLUELISTEVENT.BELIST_INSERTED)
      {
        if (this.IsInRegistry()) value.Register(this.GetComponentRegistry());
      }
      else value.UnRegister(this.GetComponentRegistry());
    }
    else if (action === BLUELISTEVENT.BELIST_UNLOADSTART && this.IsInRegistry())
    {
      for (const entity of list)
      {
        if (entity && blue.classes.QueryThisInterface(entity, EveEntity, entity.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) !== null) entity.UnRegister(this.GetComponentRegistry());
      }
    }
  }

  /**
   * Carbon EveMobile::RegisterComponents (cpp:109-120): base registration,
   * then forwards the turret sets. Gate m_display.
   *
   * @implemented
   * @carbon
   */
  RegisterComponents()
  {
    super.RegisterComponents();
    const registry = this.GetComponentRegistry();
    if (registry && this.display)
    {
      for (const turretSet of this.turretSets)
      {
        turretSet.Register(registry);
      }
    }
  }

  /**
   * Carbon EveMobile::UnRegisterComponents (cpp:126-138): base, then forwards
   * the turret sets without re-checking display.
   *
   * @implemented
   * @carbon
   */
  UnRegisterComponents()
  {
    super.UnRegisterComponents();
    const registry = this.GetComponentRegistry();
    if (registry)
    {
      for (const turretSet of this.turretSets)
      {
        turretSet.UnRegister(registry);
      }
    }
  }

  /**
   * Returns the locator index a turret slot was bound to, or 0 when the set or
   * slot has no binding.
   *
   * @implemented
   * @param {number} turretSetIndex The turret set's index.
   * @param {number} slotIndex The slot's index in the set.
   * @returns {number} The locator index, or 0.
   */
  GetTurretLocatorIndex(turretSetIndex, slotIndex)
  {
    const info = this._turretSetsLocatorInfo[turretSetIndex];
    return info ? info.locatorIndices[slotIndex] ?? 0 : 0;
  }

  /**
   * Counts authored locator prefixes, then resolves exact suffixes through the
   * base locator contract with animated joints preferred (EveMobile.cpp:480-595).
   *
   * @adapted an index holder and caller-owned matrix replace native out pointers;
   *   the existing JS return reports completion.
   * @returns {boolean} Always true.
   */
  RebuildTurretPositions()
  {
    this._turretSetsLocatorInfo.length = 0;
    this._ResetTurretLocatorCounter(false);
    const resolved = { index: 0 };
    for (const turretSet of this.turretSets)
    {
      let name = turretSet.GetLocatorName();
      let turretInName = name.includes("_turret_");
      let locatorNumber = 0;
      if (!turretInName)
      {
        let counting = this._GetTurretLocatorCountingInfo(name);
        if (!counting)
        {
          name = "locator_turret_";
          counting = this._GetTurretLocatorCountingInfo(name);
          if (!counting) continue;
          turretInName = true;
        }
        locatorNumber = counting.current;
        if (locatorNumber > counting.total)
        {
          if (!turretInName)
          {
            name = "locator_turret_";
            counting = this._GetTurretLocatorCountingInfo(name);
            if (!counting) continue;
            locatorNumber = counting.current;
          }
          else continue;
        }
      }
      if (this.clipSphereFactor !== 0 || this.clipSphereFactor2 !== 0)
      {
        turretSet.SetShaderOption("SPACE_OBJECT_CLIPPING", "SOC_ENABLED");
      }
      if (turretInName) locatorNumber = turretSet.GetSlotNumber();
      const locatorBase = name + String.fromCharCode(48 + locatorNumber);
      const locatorCount = this.CountLocatorsByPrefix(locatorBase);
      const info = { type: EveSpaceObject2.LocatorType.ELT_COUNT, locatorIndices: [] };
      for (let index = 0; index < locatorCount; index++)
      {
        const locatorName = locatorBase + String.fromCharCode(97 + index);
        info.type = this.DetermineLocatorType(locatorName, resolved);
        if (info.type !== EveSpaceObject2.LocatorType.ELT_COUNT)
        {
          const transform = this.GetLocatorTransform(info.type, resolved.index, EveMobile._locatorTransform);
          if (transform) turretSet.SetLocalTransform(index, transform);
          info.locatorIndices.push(resolved.index);
        }
      }
      this._turretSetsLocatorInfo.push(info);
      let counter = this._turretLocatorCountingInfo.get(name);
      if (!counter)
      {
        counter = { currentCount: 0, totalCount: 0 };
        this._turretLocatorCountingInfo.set(name, counter);
      }
      counter.currentCount++;
    }
    return true;
  }

  /**
   * Counts consecutive named slots in authored locators and animation bones.
   * Carbon EveMobile.cpp:326-443 accepts a-only layouts and checks matching a/b
   * bitsets when b exists; trailing name text after a/b is accepted.
   *
   * @implemented
   * @returns {number} The number of consecutive turret slots from 1, or 0 when the a and b sets do not match.
   */
  GetTurretLocatorCount()
  {
    let foundA = 0;
    let foundB = 0;
    const names = this.locators.map(locator => locator.GetName());
    if (this.animationUpdater) names.push(...this.animationUpdater.GetAnimationBoneList());
    for (const name of names)
    {
      const match = /^locator_turret_(\d+)([ab])/.exec(name);
      if (!match) continue;
      const index = Number(match[1]);
      if (!(index > 0 && index <= 32)) continue;
      if (match[2] === "a") foundA |= 1 << (index - 1);
      else foundB |= 1 << (index - 1);
    }
    if (foundA !== foundB && foundB) return 0;
    let count = 0;
    while (foundA & 1)
    {
      count++;
      foundA >>>= 1;
    }
    return count;
  }

  /**
   * Returns how many turret sets were past the targeting state at the last
   * synchronous update.
   *
   * @implemented
   * @carbon
   * @returns {number} The active turret set count.
   */
  GetActiveTurretCount()
  {
    return this.ActiveTurretCount;
  }

  /**
   * Advances the hull first, then publishes each animated joint placement
   * before updating its turret set (EveMobile.cpp:154-199).
   *
   * @adapted base typed locator lookup copies into a reusable output matrix
   *   and the existing JS update returns completion.
   * @carbon
   * @param {EveUpdateContext} context The frame's update context.
   * @returns {boolean} Always true.
   */
  UpdateSyncronous(context)
  {
    super.UpdateSyncronous(context);
    let activeCount = 0;
    for (let setIndex = 0; setIndex < this.turretSets.length; setIndex++)
    {
      const turretSet = this.turretSets[setIndex];
      if (turretSet.GetState() > EveTurretSet.State.STATE_TARGETING) activeCount++;
      const info = this._turretSetsLocatorInfo[setIndex];
      if (info && info.type === EveSpaceObject2.LocatorType.ELT_JOINT)
      {
        for (let index = 0; index < info.locatorIndices.length; index++)
        {
          const transform = this.GetLocatorTransform(info.type, info.locatorIndices[index], EveMobile._locatorTransform);
          if (transform)
          {
            turretSet.SetLocalTransform(index, transform);
            turretSet.UpdateTurretTransforms(this.GetTurretTransform(turretSet.GetSwarmID()));
          }
        }
      }
      turretSet.UpdateSyncronous(context, this.GetTurretTransform(turretSet.GetSwarmID()));
    }
    this.ActiveTurretCount = activeCount;
    return true;
  }

  /**
   * Runs the base asynchronous update and then the turret sets.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} context The frame's update context.
   * @returns {boolean} What UpdateTurretsAsyncronous returns.
   */
  UpdateAsyncronous(context)
  {
    super.UpdateAsyncronous(context);
    return this.UpdateTurretsAsyncronous(context);
  }

  /**
   * Passes Carbon's hull transform, ship data and clipping fields to every
   * turret set (EveMobile.cpp:213-231). JS retains the native stack record for
   * reuse; GetTurretTransform(0) supplies the same placement to all sets.
   *
   * @adapted a retained parent-data record replaces Carbon's stack struct: the fields Carbon's memset zeroes and the
   *   body does not set are zeroed each call, and the rest are filled from the per-object values by name. It returns
   *   true where Carbon returns void.
   * @carbon
   * @param {EveUpdateContext} context The frame's update context.
   * @returns {boolean} Always true.
   */
  UpdateTurretsAsyncronous(context)
  {
    const parent = this._turretParentData;
    // memset( &pd, 0, sizeof( IEveSpaceObject2::ParentData ) ) (cpp:217) for the fields set nowhere below.
    parent.killCount = 0;
    parent.shLighting = null;
    vec4.zero(parent.customData);
    mat4.copy(parent.transform, this.GetTurretTransform(0));
    vec4.copy(parent.shipData, this.spaceObjectShipData);
    const lane_0 = EveSpaceObject2.scratch.lane_0;
    this._psData.Copy("clipSphereCenter", parent.clipSphereCenter);
    parent.clipRadiusSq = this._psData.Copy("clipRadiusSq", lane_0)[0];
    parent.clipRadius2Sq = this._psData.Copy("clipRadius2Sq", lane_0)[0];
    parent.clipFactor = this._psData.Copy("clipSphereFactor", lane_0)[0];
    parent.clipFactor2 = this._psData.Copy("clipSphereFactor2", lane_0)[0];
    for (let i = 0; i < this.turretSets.length; i++)
    {
      const turretSet = this.turretSets[i];
      turretSet.UpdateAsyncronous(context, parent);
    }
    return true;
  }

  /**
   * Runs the base visibility pass and, while display is on, forwards visibility
   * to the turret sets.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} context The frame's update context.
   * @param {mat4} _parentTransform The parent transform handed to the base pass; identity by default.
   * @returns {boolean} False when not displayed; otherwise what the base pass returns.
   */
  UpdateVisibility(context, _parentTransform = EveMobile._identity)
  {
    const visible = super.UpdateVisibility(context, _parentTransform);
    if (!this.display) return false;
    for (let i = 0; i < this.turretSets.length; i++)
    {
      const turretSet = this.turretSets[i];
      turretSet.UpdateVisibility(context);
    }
    return visible;
  }

  /**
   * Carbon EveMobile::GetRenderables (EveMobile.cpp:278-293): appends the base renderables, with the impostor manager,
   * followed by every turret set's renderables; nothing is appended while display is off.
   *
   * @adapted returns out, where Carbon returns void
   * @carbon
   * @param {Array} out The list the renderables are appended to.
   * @param {Tr2ImpostorManager|null} impostors The impostor manager, handed to the base.
   * @returns {Array} out
   */
  GetRenderables__Impostors(out, impostors)
  {
    if (!this.display) return out;
    super.GetRenderables__Impostors(out, impostors);
    for (let i = 0; i < this.turretSets.length; i++)
    {
      const turretSet = this.turretSets[i];
      turretSet.GetRenderables(out, this._psData.Get("shLightingCoefficients"));
    }
    return out;
  }

  /**
   * Returns the hull's local bounding box grown to contain every turret set's
   * box. Adapted: with out parameters it fills them and returns true; without it
   * returns a { min, max } object.
   *
   * @adapted
   * @carbon
   * @param {vec3} [outMin] Receives the box minimum.
   * @param {vec3} [outMax] Receives the box maximum.
   * @returns {boolean|object} False when the base has no box; true when both outputs were given; otherwise { min, max }.
   */
  GetLocalBoundingBox(outMin, outMax)
  {
    const returnObject = !outMin || !outMax;
    outMin ??= vec3.create();
    outMax ??= vec3.create();
    const result = super.GetLocalBoundingBox(outMin, outMax);
    if (result === false) return false;
    for (const turretSet of this.turretSets)
    {
      if (turretSet.GetLocalBoundingBox(EveMobile._boundsMin, EveMobile._boundsMax))
      {
        vec3.min(outMin, outMin, EveMobile._boundsMin);
        vec3.max(outMax, outMax, EveMobile._boundsMax);
      }
    }
    return returnObject ? { min: outMin, max: outMax } : true;
  }

  /**
   * Sets a controller variable on the hull and forwards it to every turret set.
   *
   * @implemented
   * @carbon
   * @param {string} name The variable name.
   * @param {number} value The variable value.
   */
  SetControllerVariable(name, value)
  {
    super.SetControllerVariable(name, value);
    for (const turretSet of this.turretSets) turretSet.SetControllerVariable(name, value);
  }

  /**
   * Raises a controller event on the hull and forwards it to every turret set.
   *
   * @implemented
   * @carbon
   * @param {string} name The event name.
   */
  HandleControllerEvent(name)
  {
    super.HandleControllerEvent(name);
    for (const turretSet of this.turretSets) turretSet.HandleControllerEvent(name);
  }

  /**
   * Starts the hull's controllers and every turret set's controllers.
   *
   * @implemented
   * @carbon
   */
  StartControllers()
  {
    super.StartControllers();
    for (const turretSet of this.turretSets) turretSet.StartControllers();
  }

  /**
   * Children, turret sets and boosters are shown only while activation strength
   * is above 0.5.
   *
   * @implemented
   * @carbon
   * @returns {boolean} True when the activation strength is above 0.5.
   */
  DisplayChildren()
  {
    return this.activationStrength > 0.5;
  }

  /**
   * Forwards shader options to the hull and every turret (EveMobile.cpp:238-245).
   *
   * @implemented
   * @carbon
   * @param {string} name The shader option name.
   * @param {string} value The shader option value.
   */
  SetShaderOption(name, value)
  {
    super.SetShaderOption(name, value);
    for (const turretSet of this.turretSets) turretSet.SetShaderOption(name, value);
  }

  /**
   * Registers hull content and every turret's quad content (EveMobile.cpp:681-688).
   *
   * @implemented
   * @carbon
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer.
   */
  RegisterWithQuadRenderer(quadRenderer)
  {
    super.RegisterWithQuadRenderer(quadRenderer);
    for (const turretSet of this.turretSets) turretSet.RegisterWithQuadRenderer(quadRenderer);
  }

  /**
   * Collects hull and turret quad content (EveMobile.cpp:690-697).
   *
   * @implemented
   * @carbon
   * @param {TriFrustum} frustum The frame's frustum.
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer.
   */
  AddQuadsToQuadRenderer(frustum, quadRenderer)
  {
    super.AddQuadsToQuadRenderer(frustum, quadRenderer);
    for (let i = 0; i < this.turretSets.length; i++)
    {
      const turretSet = this.turretSets[i];
      turretSet.AddQuadsToQuadRenderer(frustum, quadRenderer);
    }
  }

  /**
   * Returns the parent transform turret sets are placed against - the live hull
   * world transform, regardless of swarm index.
   *
   * @implemented
   * @carbon
   * @param {number} _turretSetIndex Unused.
   * @returns {mat4} The live world transform.
   */
  GetTurretTransform(_turretSetIndex = 0)
  {
    return this.worldTransform;
  }

  /**
   * Rebuilds the per-name-prefix counters that allocate turret sets to numbered
   * locators, resetting each prefix's running count and, when asked, recomputing
   * its total from the digit that follows the prefix.
   *
   * @carbon
   * @param {boolean} updateTotal Whether to recompute each prefix's total.
   */
  _ResetTurretLocatorCounter(updateTotal)
  {
    for (const locator of this.locators)
    {
      const name = locator.GetName();
      const separator = name.lastIndexOf("_");
      if (separator < 0) continue;
      const prefix = name.slice(0, separator + 1);
      let info = this._turretLocatorCountingInfo.get(prefix);
      if (!info)
      {
        info = { currentCount: 0, totalCount: 0 };
        this._turretLocatorCountingInfo.set(prefix, info);
      }
      else info.currentCount = 0;
      if (updateTotal)
      {
        const number = Number.parseInt(name.slice(separator + 1, separator + 2), 10) || 0;
        info.totalCount = Math.max(info.totalCount, number);
      }
    }
  }

  /**
   * Returns the next locator number to allocate for a name prefix together with
   * that prefix's total, or null when the prefix is unknown.
   *
   * @carbon
   * @param {string} name The locator name prefix.
   * @returns {object|null} { current, total }, or null for an unknown prefix.
   */
  _GetTurretLocatorCountingInfo(name)
  {
    const info = this._turretLocatorCountingInfo.get(name);
    return info ? { current: info.currentCount + 1, total: info.totalCount } : null;
  }

  static _identity = mat4.create();
  static _locatorTransform = mat4.create();
  static _boundsMin = vec3.create();
  static _boundsMax = vec3.create();

  /**
   * Carbon: EveMobile::GetDebugOptions (EveMobile.cpp:311-320): the space object's options, then each turret set's.
   *
   * @implemented
   * @param {Tr2DebugRendererOptions} options Debug options to fill.
   * @carbon
   */
  GetDebugOptions(options)
  {
    super.GetDebugOptions(options);
    const turretSets = this.turretSets;
    for (let index = 0; index < turretSets.length; index++) turretSets[index].GetDebugOptions(options);
  }

  /**
   * Carbon: EveMobile::RenderDebugInfo (EveMobile.cpp:300-309): the space object's, then each turret set's.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer Debug renderer to draw into.
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    super.RenderDebugInfo(renderer);
    const turretSets = this.turretSets;
    for (let index = 0; index < turretSets.length; index++) turretSets[index].RenderDebugInfo(renderer);
  }
}

// Native exposure maps the concrete class explicitly.

// EveMobile_Blue.cpp: native exposure.
