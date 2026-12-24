import { exposure as be } from "#be";
import { ITr2DebugRenderable } from "../../../../blue/interfaces/ITr2DebugRenderable.js";
// Source: trinity/trinity/Eve/Turret/EveTurretFiringFX.h
// Source: trinity/trinity/Eve/Turret/EveTurretFiringFX.cpp
// Source: trinity/trinity/Eve/Turret/EveTurretFiringFX_Blue.cpp
import { IsMatch, BlueClasses, BlueList } from "#blue";

import { type } from "#schema";
import { BeClasses, getRegisteredConstructor } from "#exposure/registry";
import { EveEntity } from "../../EveEntity.js";
import { EveTurretFiringFXPerMuzzleData } from "./EveTurretFiringFXPerMuzzleData.js";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { CjsStretchRuntime } from "../../renderable/stretch/CjsStretchRuntime.js";
import { ImpactConfiguration } from "../../../generated/include/enums.js";
import { ITr2ControllerOwner } from "../../../controllers/ITr2ControllerOwner.js";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { INotify } from "#exposure/interfaces/INotify";
import { IListNotify } from "#exposure/interfaces/IListNotify";
import { blue } from "../../../../blue/blue.js";
import { BLUELISTEVENT } from "#consts/blue";
import { EveUpdateContext } from "../../EveUpdateContext.js";
import { IEveFiringEffectElement } from "../../IEveFiringEffectElement.js";

/** Coordinates a turret set's multi-muzzle firing effects, delays, stretch endpoints, observers, and impact timing. */
@be.define({
  name: "EveTurretFiringFX",
  // EveTurretFiringFX.h:33-38: the C++ base list, in Carbon's order.
  inherit: [ IInitialize, INotify, IListNotify, ITr2ControllerOwner, ITr2DebugRenderable, EveEntity ],
  // EveTurretFiringFX_Blue.cpp:12-69, in Carbon's order.
  interfaces: [ IInitialize, INotify, IListNotify, ITr2ControllerOwner, EveEntity ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "useMuzzleTransform", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "isFiring", be.READ ],
    [ be.ATTR, "firingDuration", be.READ ],
    [ be.ATTR, "firingDurationOverride", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "firingPeakTime", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "isLoopFiring", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "boneName", be.READWRITE | be.PERSIST ],
    [ be.PROP_PERSISTED, "firingDelay1" ],
    [ be.PROP_PERSISTED, "firingDelay2" ],
    [ be.PROP_PERSISTED, "firingDelay3" ],
    [ be.PROP_PERSISTED, "firingDelay4" ],
    [ be.PROP_PERSISTED, "firingDelay5" ],
    [ be.PROP_PERSISTED, "firingDelay6" ],
    [ be.PROP_PERSISTED, "firingDelay7" ],
    [ be.PROP_PERSISTED, "firingDelay8" ],
    [ be.PROP_PERSISTED, "firingDelay9" ],
    [ be.PROP_PERSISTED, "firingDelay10" ],
    [ be.PROP_PERSISTED, "firingDelay11" ],
    [ be.PROP_PERSISTED, "firingDelay12" ],
    [ be.ATTR, "stretch", be.READ | be.PERSIST ],
    [ be.ATTR, "endPosition", be.READWRITE ],
    [ be.ATTR, "scaleEffectTarget", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "minRadius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxRadius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "minScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "startCurveSet", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "stopCurveSet", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sourceObserver", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "destinationObserver", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "GetPerMuzzleEffectCount", be.WRAP ]
  ]
})
export class EveTurretFiringFX extends IInitialize
{
  // Inherited from EveEntity (EveEntity.h:58-61)

  /** m_registry (EveComponentRegistry*) - runtime-only. */
  registry = null;

  /** m_componentIndexLookup (std::vector<std::pair<uint32_t, uint32_t>>) - runtime-only. */
  _componentIndexLookup = new Map();

  /** m_indexInRegistry (size_t) - runtime-only. */
  indexInRegistry = -1;

  /** m_startCurveSet (TriCurveSetPtr) [READWRITE, PERSIST]
   * Curve set played when a muzzle starts firing.
   * @type {TriCurveSet|null}
   */
  @type.object.ref("TriCurveSet")
  startCurveSet = null;

  /** m_stopCurveSet (TriCurveSetPtr) [READWRITE, PERSIST]
   * Curve set played when firing stops.
   * @type {TriCurveSet|null}
   */
  @type.object.ref("TriCurveSet")
  stopCurveSet = null;

  /** m_stretch (PIEveFiringEffectElementVector) [READ, PERSIST]
   * Firing elements associated with the muzzle slots.
   * @type {Array<IEveFiringEffectElement>}
   */
  @type.list("IEveFiringEffectElement")
  stretch = new BlueList();

  /** m_name (std::string) [READWRITE, PERSIST]
   * Name identifying the firing effect.
   * @type {string}
   */
  @type.string
  name = "";

  /** m_firingPeakTime (float) [READWRITE, PERSIST]
   * Offset into the burst used to time the target impact.
   * @type {number}
   */
  @type.float32
  firingPeakTime = 0;

  /**
   * Carbon EveTurretFiringFX constructor (cpp:48).
   *
   * @implemented
   */
  constructor()
  {
    super();
    this.stretch.SetNotify(this);
  }

  /** MAP_ATTRIBUTE("firingDelay1", m_perMuzzleData[0].constantDelay) [READWRITE, PERSIST]
   * Authored start delay added to muzzle 1 when preparing a burst.
   * @returns {number}
   */
  @type.float32
  get firingDelay1()
  {
    return this._perMuzzleData[0].constantDelay;
  }

  /**
   * Writes muzzle 1's constant delay in place.
   * @param {number} value The delay in seconds.
   */
  set firingDelay1(value)
  {
    this._perMuzzleData[0].constantDelay = value;
  }

  /** MAP_ATTRIBUTE("firingDelay2", m_perMuzzleData[1].constantDelay) [READWRITE, PERSIST]
   * Authored start delay added to muzzle 2 when preparing a burst.
   * @returns {number}
   */
  @type.float32
  get firingDelay2()
  {
    return this._perMuzzleData[1].constantDelay;
  }

  /**
   * Writes muzzle 2's constant delay in place.
   * @param {number} value The delay in seconds.
   */
  set firingDelay2(value)
  {
    this._perMuzzleData[1].constantDelay = value;
  }

  /** MAP_ATTRIBUTE("firingDelay3", m_perMuzzleData[2].constantDelay) [READWRITE, PERSIST]
   * Authored start delay added to muzzle 3 when preparing a burst.
   * @returns {number}
   */
  @type.float32
  get firingDelay3()
  {
    return this._perMuzzleData[2].constantDelay;
  }

  /**
   * Writes muzzle 3's constant delay in place.
   * @param {number} value The delay in seconds.
   */
  set firingDelay3(value)
  {
    this._perMuzzleData[2].constantDelay = value;
  }

  /** MAP_ATTRIBUTE("firingDelay4", m_perMuzzleData[3].constantDelay) [READWRITE, PERSIST]
   * Authored start delay added to muzzle 4 when preparing a burst.
   * @returns {number}
   */
  @type.float32
  get firingDelay4()
  {
    return this._perMuzzleData[3].constantDelay;
  }

  /**
   * Writes muzzle 4's constant delay in place.
   * @param {number} value The delay in seconds.
   */
  set firingDelay4(value)
  {
    this._perMuzzleData[3].constantDelay = value;
  }

  /** MAP_ATTRIBUTE("firingDelay5", m_perMuzzleData[4].constantDelay) [READWRITE, PERSIST]
   * Authored start delay added to muzzle 5 when preparing a burst.
   * @returns {number}
   */
  @type.float32
  get firingDelay5()
  {
    return this._perMuzzleData[4].constantDelay;
  }

  /**
   * Writes muzzle 5's constant delay in place.
   * @param {number} value The delay in seconds.
   */
  set firingDelay5(value)
  {
    this._perMuzzleData[4].constantDelay = value;
  }

  /** MAP_ATTRIBUTE("firingDelay6", m_perMuzzleData[5].constantDelay) [READWRITE, PERSIST]
   * Authored start delay added to muzzle 6 when preparing a burst.
   * @returns {number}
   */
  @type.float32
  get firingDelay6()
  {
    return this._perMuzzleData[5].constantDelay;
  }

  /**
   * Writes muzzle 6's constant delay in place.
   * @param {number} value The delay in seconds.
   */
  set firingDelay6(value)
  {
    this._perMuzzleData[5].constantDelay = value;
  }

  /** MAP_ATTRIBUTE("firingDelay7", m_perMuzzleData[6].constantDelay) [READWRITE, PERSIST]
   * Authored start delay added to muzzle 7 when preparing a burst.
   * @returns {number}
   */
  @type.float32
  get firingDelay7()
  {
    return this._perMuzzleData[6].constantDelay;
  }

  /**
   * Writes muzzle 7's constant delay in place.
   * @param {number} value The delay in seconds.
   */
  set firingDelay7(value)
  {
    this._perMuzzleData[6].constantDelay = value;
  }

  /** MAP_ATTRIBUTE("firingDelay8", m_perMuzzleData[7].constantDelay) [READWRITE, PERSIST]
   * Authored start delay added to muzzle 8 when preparing a burst.
   * @returns {number}
   */
  @type.float32
  get firingDelay8()
  {
    return this._perMuzzleData[7].constantDelay;
  }

  /**
   * Writes muzzle 8's constant delay in place.
   * @param {number} value The delay in seconds.
   */
  set firingDelay8(value)
  {
    this._perMuzzleData[7].constantDelay = value;
  }

  /** MAP_ATTRIBUTE("firingDelay9", m_perMuzzleData[8].constantDelay) [READWRITE, PERSIST]
   * Authored start delay added to muzzle 9 when preparing a burst.
   * @returns {number}
   */
  @type.float32
  get firingDelay9()
  {
    return this._perMuzzleData[8].constantDelay;
  }

  /**
   * Writes muzzle 9's constant delay in place.
   * @param {number} value The delay in seconds.
   */
  set firingDelay9(value)
  {
    this._perMuzzleData[8].constantDelay = value;
  }

  /** MAP_ATTRIBUTE("firingDelay10", m_perMuzzleData[9].constantDelay) [READWRITE, PERSIST]
   * Authored start delay added to muzzle 10 when preparing a burst.
   * @returns {number}
   */
  @type.float32
  get firingDelay10()
  {
    return this._perMuzzleData[9].constantDelay;
  }

  /**
   * Writes muzzle 10's constant delay in place.
   * @param {number} value The delay in seconds.
   */
  set firingDelay10(value)
  {
    this._perMuzzleData[9].constantDelay = value;
  }

  /** MAP_ATTRIBUTE("firingDelay11", m_perMuzzleData[10].constantDelay) [READWRITE, PERSIST]
   * Authored start delay added to muzzle 11 when preparing a burst.
   * @returns {number}
   */
  @type.float32
  get firingDelay11()
  {
    return this._perMuzzleData[10].constantDelay;
  }

  /**
   * Writes muzzle 11's constant delay in place.
   * @param {number} value The delay in seconds.
   */
  set firingDelay11(value)
  {
    this._perMuzzleData[10].constantDelay = value;
  }

  /** MAP_ATTRIBUTE("firingDelay12", m_perMuzzleData[11].constantDelay) [READWRITE, PERSIST]
   * Authored start delay added to muzzle 12 when preparing a burst.
   * @returns {number}
   */
  @type.float32
  get firingDelay12()
  {
    return this._perMuzzleData[11].constantDelay;
  }

  /**
   * Writes muzzle 12's constant delay in place.
   * @param {number} value The delay in seconds.
   */
  set firingDelay12(value)
  {
    this._perMuzzleData[11].constantDelay = value;
  }

  /** m_endPosition (Vector3) [READWRITE]
   * World-space target point shared by the firing elements.
   * @type {Float32Array}
   */
  @type.vec3
  endPosition = vec3.create();

  /** m_firingDuration (float) [READ]
   * Resolved duration used to expire non-looping muzzle effects.
   * @type {number}
   */
  @type.float32
  firingDuration = 1000;

  /** m_isFiring (bool) [READ]
   * Whether the effect is currently armed or firing.
   * @type {boolean}
   */
  @type.boolean
  isFiring = false;

  /** m_destinationObserver (TriObserverLocalPtr) [READWRITE, PERSIST]
   * Observer updated at the target endpoint.
   * @type {TriObserverLocal|null}
   */
  @type.object.ref("TriObserverLocal")
  destinationObserver = null;

  /** m_sourceObserver (TriObserverLocalPtr) [READWRITE, PERSIST]
   * Observer updated from the first muzzle transform.
   * @type {TriObserverLocal|null}
   */
  @type.object.ref("TriObserverLocal")
  sourceObserver = null;

  /** m_firingDurationOverride (float) [READWRITE, NOTIFY, PERSIST]
   * Authored duration override; a negative value uses the element curve duration.
   * @type {number}
   */


  @type.float32
  firingDurationOverride = -1;

  /** m_useMuzzleTransform (bool) [READWRITE, PERSIST]
   * Whether firing elements use the full muzzle transform instead of its translation.
   * @type {boolean}
   */
  @type.boolean
  useMuzzleTransform = false;

  /** m_isLoopFiring (bool) [READWRITE, PERSIST]
   * Whether muzzle effects remain active beyond the resolved firing duration.
   * @type {boolean}
   */
  @type.boolean
  isLoopFiring = false;

  /** m_boneName (BlueSharedString) [READWRITE, PERSIST]
   * Bone name used to locate the firing muzzle.
   * @type {string}
   */
  @type.sharedString
  boneName = "Pos_Fire";

  /** m_display (bool) [READWRITE, NOTIFY]
   * Whether active firing elements are registered for display.
   * @type {boolean}
   */
  @type.boolean
  display = true;

  /** m_scaleEffectTarget (bool) [READWRITE, PERSIST]
   * Whether target radius controls destination-object scale.
   * @type {boolean}
   */
  @type.boolean
  scaleEffectTarget = false;

  /** m_minRadius (float) [READWRITE, PERSIST]
   * Target radius mapped to the minimum destination-object scale.
   * @type {number}
   */
  @type.float32
  minRadius = 30;

  /** m_maxRadius (float) [READWRITE, PERSIST]
   * Target radius mapped to the maximum destination-object scale.
   * @type {number}
   */
  @type.float32
  maxRadius = 3000;

  /** m_minScale (float) [READWRITE, PERSIST]
   * Destination-object scale at or below the minimum target radius.
   * @type {number}
   */
  @type.float32
  minScale = 1;

  /**
   * m_perMuzzleData[MUZZLECOUNT_MAX] (EveTurretFiringFX.h:198): the fixed
   * per-muzzle records, never resized. The constructor's writes (cpp:50-58) are
   * the record defaults except the invalid bone ID; elapsedTime, which Carbon
   * leaves unset there, keeps the record's 0.
   * @type {Array<EveTurretFiringFXPerMuzzleData>}
   * @carbon
   */
  _perMuzzleData = Array.from({ length: EveTurretFiringFX.MUZZLE_COUNT_MAX }, () =>
  {
    const data = new EveTurretFiringFXPerMuzzleData();
    data.muzzlePositionBoneID = EveTurretFiringFX.INVALID_INDEX;
    return data;
  });

  /**
   * Whether firing elements display their source endpoint objects.
   * @type {boolean}
   * @carbon
   */
  _displaySourceObject = true;

  /**
   * Whether firing elements display their destination endpoint objects.
   * @type {boolean}
   * @carbon
   */
  _displayDestObject = true;

  /**
   * Last impact surface configuration used to update the destination audio emitter switch.
   * @type {number}
   * @carbon
   */
  _impactConfiguration = EveTurretFiringFX.ImpactConfiguration.IMPACT_INVALID;

  /**
   * Resolves the firing duration, preferring a non-negative firingDurationOverride and otherwise the longest
   * stretch-element curve.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always true.
   */
  Initialize()
  {
    if (this.firingDurationOverride >= 0) this.firingDuration = this.firingDurationOverride;
    else
    {
      const duration = this.GetCurveDuration();
      if (duration > 0) this.firingDuration = duration;
    }
    return true;
  }

  /**
   * Stops firing and runs one asynchronous then one synchronous update so the
   * stretch elements settle into their stopped state before the effect is
   * discarded. JS stamps the fresh context with the unchanged Blue ticks and
   * restores the native time-taking constructor's LOD defaults.
   *
   * @adapted JavaScript has no constructor overloads, so the context's time and LOD factor are set after construction.
   * @carbon
   */
  CleanUp()
  {
    this.StopFiring();
    const context = new EveUpdateContext();
    context.SetTime(blue.os.GetCurrentFrameTime());
    context.SetLodFactor(1);
    this.UpdateAsynchronous(context);
    this.UpdateSynchronous(context);
  }

  /**
   * Recomputes the firing duration after a property change, taking the override
   * when it is non-negative and the longest element curve otherwise.
   * JS identifies the changed native member by its exposed name.
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {*} propertyName The changed member, matched by name with IsMatch.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "firingDurationOverride"))
    {
      this.firingDuration = this.firingDurationOverride >= 0 ? this.firingDurationOverride : this.GetCurveDuration();
    }
    if (IsMatch(propertyName, "display")) this.ReRegister();
    return true;
  }

  /**
   * Registers inserted or removed firing elements after a live stretch-list mutation.
   * Loading events are ignored; the list owner dispatches notifications after mutation.
   *
   * @adapted JavaScript has no pointer casts, so BlueCastPtr is a QueryThisInterface call; the cast and the registry
   *   lookup come before the event test, where Carbon makes them inside each case
   * @param {number} event Native BLUELISTEVENT flags.
   * @param {number} _key Changed index.
   * @param {number} _key2 Secondary index.
   * @param {object|null} value Changed element.
   * @param {Array|null} list Changed list.
   * @carbon
   */
  OnListModified(event, _key, _key2, value, list)
  {
    if (!this.isFiring || list !== this.stretch || (event & BLUELISTEVENT.BELIST_LOADING)) return;
    if (!value || blue.classes.QueryThisInterface(value, EveEntity, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) === null) return;
    const registry = this.GetComponentRegistry();
    if (!registry) return;
    const operation = event & BLUELISTEVENT.BELIST_EVENTMASK;
    if (operation === BLUELISTEVENT.BELIST_INSERTED && this.display) value.Register(registry);
    else if (operation === BLUELISTEVENT.BELIST_REMOVED) value.UnRegister(registry);
  }

  /**
   * Binds a muzzle slot to a parent bone id; a muzzle id outside the
   * twelve-muzzle range is ignored rather than reported.
   *
   * @implemented
   * @carbon
   * @param {number} muzzleID The muzzle slot, 0 to 11.
   * @param {number} boneID The parent bone id, read as an unsigned 32-bit integer.
   */
  SetMuzzleBoneID(muzzleID, boneID)
  {
    if (muzzleID >= 0 && muzzleID < EveTurretFiringFX.MUZZLE_COUNT_MAX) this._perMuzzleData[muzzleID].muzzlePositionBoneID = Number(boneID) >>> 0;
  }

  /**
   * Copies a world muzzle transform into a muzzle slot; a muzzle id outside the
   * twelve-muzzle range is ignored rather than reported.
   *
   * @implemented
   * @carbon
   * @param {number} muzzleID The muzzle slot, 0 to 11.
   * @param {mat4} transform The muzzle's world transform.
   */
  SetMuzzleTransform(muzzleID, transform)
  {
    if (muzzleID >= 0 && muzzleID < EveTurretFiringFX.MUZZLE_COUNT_MAX) mat4.copy(this._perMuzzleData[muzzleID].muzzleTransform, transform);
  }

  /**
   * Reads a muzzle slot's world transform, falling back to identity for a slot that was never populated.
   * @param {number} muzzleID Muzzle slot to read.
   * @param {mat4} out Caller-owned matrix to fill; identity outside the muzzle range.
   * @returns {mat4} out.
   */
  GetMuzzleTransform(muzzleID, out)
  {
    if (muzzleID >= 0 && muzzleID < EveTurretFiringFX.MUZZLE_COUNT_MAX) return mat4.copy(out, this._perMuzzleData[muzzleID].muzzleTransform);
    return mat4.copy(out, EveTurretFiringFX._identity);
  }

  /**
   * Sets the world point every stretch element extends towards, which is the
   * impact end of the shot.
   *
   * @implemented
   * @carbon
   * @param {vec3} value The end position.
   */
  SetEndPosition(value)
  {
    vec3.copy(this.endPosition, value);
  }

  /**
   * Scales each stretch element's destination object between minScale and
   * maxScale by where the target radius falls in the minRadius..maxRadius band,
   * and hands the raw radius to the destination observer as an audio attenuation
   * factor; does nothing unless scaleEffectTarget is authored.
   *
   * @implemented
   * @carbon
   * @param {number} radius The target radius.
   */
  SetScaleByRadius(radius)
  {
    if (!this.scaleEffectTarget) return;
    const scale = Math.max(this.minScale, Math.min(this.maxScale,
      (radius - this.minRadius) * (this.maxScale - this.minScale) / (this.maxRadius - this.minRadius) + this.minScale));
    for (let i = 0; i < this.stretch.length; i++)
    {
      const stretch = this.stretch[i];
      if (!stretch) continue;
      stretch.SetDestObjectScale(scale);
    }
    if (this.destinationObserver)
    {
      const emitter = this.destinationObserver.GetObserver();
      const contract = getRegisteredConstructor("ITr2AudEmitter");
      if (emitter && contract && blue.classes.QueryThisInterface(emitter, contract, emitter.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) !== null)
      {
        emitter.SetAttenuationScalingFactor(radius);
      }
    }
  }

  /**
   * Restarts a looping burst by telling every stretch element to move again,
   * without resetting the per-muzzle delays that PrepareFiring establishes.
   *
   * @implemented
   * @carbon
   */
  PrepareFiringEffectMoveObjects()
  {
    for (let i = 0; i < this.stretch.length; i++)
    {
      const stretch = this.stretch[i];
      if (!stretch) continue;
      stretch.StartMoving();
    }
    if (!this.isFiring)
    {
      this.isFiring = true;
      this.ReRegister();
    }
  }

  /**
   * Arms the muzzles for a burst: selected muzzles start after delay plus their authored constant delay, every other muzzle is pushed out of reach with a maximal delay.
   *
   * @implemented
   * @param {number} delay Common start delay added to each muzzle's authored constant delay.
   * @param {number} [muzzleID] First muzzle of the firing group; INVALID_INDEX arms every muzzle.
   * @param {number} [muzzleCount] Number of consecutive muzzles in the group.
   * @carbon
   */
  PrepareFiring(delay, muzzleID = EveTurretFiringFX.INVALID_INDEX, muzzleCount = EveTurretFiringFX.INVALID_INDEX)
  {
    for (let index = 0; index < this.stretch.length; index++)
    {
      const selected = muzzleID === EveTurretFiringFX.INVALID_INDEX || (index >= muzzleID && index < muzzleID + muzzleCount);
      const data = this._perMuzzleData[index];
      data.currentStartDelay = selected ? Number(delay) + data.constantDelay : Number.MAX_VALUE;
      data.started = false;
      data.readyToStart = false;
      data.elapsedTime = 0;
    }
    if (!this.isFiring)
    {
      this.isFiring = true;
      this.ReRegister();
    }
  }

  /**
   * The longest curve duration across the stretch elements, which is what the
   * firing duration falls back to when no override is authored.
   *
   * @implemented
   * @carbon
   * @returns {number} The longest curve duration; 0 without elements.
   */
  GetCurveDuration()
  {
    let duration = 0;
    for (let i = 0; i < this.stretch.length; i++)
    {
      const stretch = this.stretch[i];
      if (!stretch) continue;
      duration = Math.max(duration, Number(stretch.GetCurveDuration()));
    }
    return duration;
  }

  /**
   * Averages the translation of every started muzzle transform, which is the point the shot is heard and seen to leave from.
   *
   * @implemented
   * @param {vec3} out Caller-owned vector filled with the averaged position.
   * @returns {boolean} False when the effect is not firing or no muzzle has started, in which case out is left untouched.
   * @carbon
   */
  GetStartPosition(out)
  {
    if (!this.isFiring) return false;
    vec3.zero(EveTurretFiringFX._startPosition);
    let count = 0;
    // The muzzles the stretch elements use: the first stretch.length of _perMuzzleData.
    const muzzles = Math.min(this._perMuzzleData.length, this.stretch.length);
    for (let i = 0; i < muzzles; i++)
    {
      const data = this._perMuzzleData[i];
      if (!data.started) continue;
      EveTurretFiringFX._startPosition[0] += data.muzzleTransform[12];
      EveTurretFiringFX._startPosition[1] += data.muzzleTransform[13];
      EveTurretFiringFX._startPosition[2] += data.muzzleTransform[14];
      count++;
    }
    if (!count) return false;
    vec3.scale(out, EveTurretFiringFX._startPosition, 1 / count);
    return true;
  }

  /**
   * The firing duration in force: the override when non-negative, otherwise the
   * duration resolved at Initialize.
   *
   * @implemented
   * @carbon
   * @returns {number} The firing duration.
   */
  GetFiringDuration()
  {
    return this.firingDurationOverride >= 0 ? this.firingDurationOverride : this.firingDuration;
  }

  /**
   * The authored offset into the burst at which the shot is considered to land,
   * used to time the target's impact.
   *
   * @implemented
   * @carbon
   * @returns {number} The firing peak time.
   */
  GetFiringPeakTime()
  {
    return this.firingPeakTime;
  }

  /**
   * The name of the bone muzzle locators are resolved under, Pos_Fire unless
   * authored otherwise.
   *
   * @implemented
   * @carbon
   * @returns {string} The bone name.
   */
  GetFiringBoneName()
  {
    return this.boneName;
  }

  /**
   * Starts one muzzle: its stretch element begins firing, the start curve set
   * plays backdated by the muzzle's remaining delay and the stop curve set is
   * halted; returns false when the muzzle has no record or no element.
   *
   * @implemented
   * @carbon
   * @param {number} muzzleID The muzzle slot.
   * @returns {boolean} False when the muzzle has no record or no element; otherwise true.
   */
  StartMuzzleEffect(muzzleID)
  {
    const data = this._perMuzzleData[muzzleID];
    if (!data || !this.stretch[muzzleID]) return false;
    this.stretch[muzzleID].StartFiring(data.currentStartDelay);
    if (this.startCurveSet) this.startCurveSet.PlayFrom(-data.currentStartDelay);
    if (this.stopCurveSet) this.stopCurveSet.Stop();
    data.started = true;
    data.readyToStart = false;
    return true;
  }

  /**
   * Stops every stretch element, clears all per-muzzle timers, halts the start
   * curve set and plays the stop curve set; does nothing when the effect is not
   * firing.
   *
   * @implemented
   * @carbon
   */
  StopFiring()
  {
    if (!this.isFiring) return;
    for (let index = 0; index < this.stretch.length; index++)
    {
      const stretch = this.stretch[index];
      if (stretch) stretch.StopFiring();
      Object.assign(this._perMuzzleData[index], { started: false, readyToStart: false, currentStartDelay: 0, elapsedTime: 0 });
    }
    if (this.startCurveSet) this.startCurveSet.Stop();
    if (this.stopCurveSet) this.stopCurveSet.Play();
    this.isFiring = false;
    this.ReRegister();
  }

  /**
   * Whether any muzzle has run its delay down but not yet started, and is still
   * inside the firing duration or belongs to a looping effect.
   *
   * @implemented
   * @carbon
   * @returns {boolean} True when a muzzle is ready to fire.
   */
  ReadyToFire()
  {
    return this._perMuzzleData.slice(0, this.stretch.length).some(data =>
      (data.elapsedTime < this.firingDuration || this.isLoopFiring) && !data.started && data.readyToStart);
  }

  /**
   * Advances each muzzle's delay and elapsed time, starts the muzzles whose
   * delay expired, pushes the muzzle and end transforms into their stretch
   * elements, then updates the active curve set and both observers; returns
   * whether a muzzle started firing on this call. JS executes the task phase serially.
   * Carbon: EveTurretFiringFX::UpdateAsynchronous (trinity/trinity/Eve/Turret/EveTurretFiringFX.cpp:477-569).
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} context The frame's update context; supplies the delta time and time.
   * @returns {boolean} Whether a muzzle started firing.
   */
  UpdateAsynchronous(context)
  {
    const deltaTime = context.GetDeltaT();
    let justFired = false;
    for (let index = 0; index < this.stretch.length; index++)
    {
      const data = this._perMuzzleData[index];
      const stretch = this.stretch[index];
      if (data.started) data.elapsedTime += deltaTime;
      if (!(data.elapsedTime < this.firingDuration || this.isLoopFiring)) continue;
      if (this.isFiring)
      {
        if (!data.started)
        {
          if (data.readyToStart)
          {
            this.StartMuzzleEffect(index);
            data.currentStartDelay = 0;
            data.elapsedTime = 0;
            justFired = true;
          }
          else data.currentStartDelay -= deltaTime;
          if (data.currentStartDelay <= 0) data.readyToStart = true;
        }
        if (data.started)
        {
          const source = this.useMuzzleTransform && data.muzzlePositionBoneID !== EveTurretFiringFX.INVALID_INDEX
            ? data.muzzleTransform
            : data.muzzleTransform.subarray(12, 15);
          stretch.SetFiringTransform(source, this.endPosition);
          stretch.DisplayEndPoints(this._displaySourceObject, this._displayDestObject);
        }
        stretch.UpdateEffectAsync(context);
      }
    }
    const curveSet = this.isFiring ? this.startCurveSet : this.stopCurveSet;
    const time = context.GetTime();
    if (curveSet) curveSet.Update__RealTimeSimTime(time, time);
    if (this.sourceObserver) this.sourceObserver.Update(this._perMuzzleData[0].muzzleTransform);
    if (this.destinationObserver) this.destinationObserver.Update(CjsStretchRuntime.translationMatrix(this.endPosition, EveTurretFiringFX._destinationTransform));
    return justFired;
  }

  /**
   * Runs the synchronous element update for every muzzle still inside the firing
   * duration, or for all of them when the effect loops. JS executes the task phase serially.
   * Carbon: EveTurretFiringFX::UpdateSynchronous (trinity/trinity/Eve/Turret/EveTurretFiringFX.cpp:571-583).
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} context The frame's update context.
   * @returns {boolean} Always true.
   */
  UpdateSynchronous(context)
  {
    for (let index = 0; index < this.stretch.length; index++)
    {
      const data = this._perMuzzleData[index];
      if (data.elapsedTime < this.firingDuration || this.isLoopFiring) this.stretch[index].UpdateEffectSync(context);
    }
    return true;
  }

  /**
   * Runs the asynchronous then synchronous phase in order and reports whether a
   * muzzle started firing.
   *
   * @param {EveUpdateContext} context The frame's update context.
   * @returns {boolean} Whether a muzzle started firing.
   */
  Update(context)
  {
    const fired = this.UpdateAsynchronous(context);
    this.UpdateSynchronous(context);
    return fired;
  }

  /**
   * Updates visibility on every started element and, when several muzzles fire
   * without using a valid bone transform, merges them by shifting the set's intensity onto
   * the first element as the muzzle cluster shrinks below the frustum's LOD
   * angle; gated on display and isFiring.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} context The frame's update context; supplies the frustum.
   */
  UpdateVisibility(context)
  {
    if (!(this.display && this.isFiring)) return;
    const active = [];
    for (let index = 0; index < this.stretch.length; index++)
    {
      const data = this._perMuzzleData[index];
      const stretch = this.stretch[index];
      if (stretch && data.started && (data.elapsedTime <= this.firingDuration || this.isLoopFiring))
      {
        stretch.UpdateVisibility(context, EveTurretFiringFX._identity);
      }
      if (stretch && data.started && (data.elapsedTime < this.firingDuration || this.isLoopFiring))
      {
        active.push(index);
      }
    }
    if (active.length <= 1 || (this.useMuzzleTransform && active.some(index => this._perMuzzleData[index].muzzlePositionBoneID !== EveTurretFiringFX.INVALID_INDEX))) return;
    vec3.zero(EveTurretFiringFX._center);
    for (let i = 0; i < active.length; i++)
    {
      const index = active[i];
      vec3.add(EveTurretFiringFX._center, EveTurretFiringFX._center, this._perMuzzleData[index].muzzleTransform.subarray(12, 15));
    }
    vec3.scale(EveTurretFiringFX._center, EveTurretFiringFX._center, 1 / active.length);
    let radius = 0;
    for (let i = 0; i < active.length; i++)
    {
      const index = active[i];
      radius = Math.max(radius, vec3.distance(EveTurretFiringFX._center, this._perMuzzleData[index].muzzleTransform.subarray(12, 15)));
    }
    const frustum = context.GetFrustum();
    const viewPosition = frustum.viewPos;
    const angle = Math.atan(radius * 2 / (vec3.distance(viewPosition, EveTurretFiringFX._center) + 1));
    const lodAngle = frustum.fov * 0.002;
    const merge = angle <= lodAngle ? 0 : Math.min((angle - lodAngle) / lodAngle, 1);
    active.forEach((index, order) => this.stretch[index].SetIntensity(order ? merge : active.length + (1 - active.length) * merge));
  }

  /**
   * Appends the renderables of every started element still inside the firing
   * duration to out; gated on display and isFiring. JS returns the caller's output array.
   *
   * @adapted
   * @carbon
   * @param {Array} out The list the renderables are appended to.
   * @returns {Array} out
   */
  GetRenderables(out)
  {
    if (!(this.display && this.isFiring)) return out;
    for (let index = 0; index < this.stretch.length; index++)
    {
      const data = this._perMuzzleData[index];
      if (data.started && (data.elapsedTime <= this.firingDuration || this.isLoopFiring)) this.stretch[index].GetRenderables(out);
    }
    return out;
  }

  /**
   * Registers every stretch with the quad renderer (cpp:771-777).
   *
   * @implemented
   * @carbon
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer.
   */
  RegisterWithQuadRenderer(quadRenderer)
  {
    for (let i = 0; i < this.stretch.length; i++)
    {
      const stretch = this.stretch[i];
      stretch.RegisterWithQuadRenderer(quadRenderer);
    }
  }

  /**
   * Collects stretch quads only while displayed and firing (cpp:780-792).
   *
   * @implemented
   * @carbon
   * @param {TriFrustum} frustum The frame's frustum.
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer.
   */
  AddQuadsToQuadRenderer(frustum, quadRenderer)
  {
    if (!this.display || !this.isFiring) return;
    for (let i = 0; i < this.stretch.length; i++)
    {
      const stretch = this.stretch[i];
      stretch.AddQuadsToQuadRenderer(frustum, quadRenderer);
    }
  }

  /** m_maxScale (float) [READWRITE, PERSIST]
   * Destination-object scale at or above the maximum target radius.
   * @type {number}
   */
  @type.float32
  maxScale = 10;

  /**
   * The number of muzzles the effect drives, which is the number of authored
   * stretch elements rather than the twelve-muzzle maximum.
   *
   * @implemented
   * @returns {number} The number of stretch elements.
   */
  GetPerMuzzleEffectCount()
  {
    return this.stretch.length;
  }

  /**
   * The parent bone id bound to a muzzle slot, or INVALID_INDEX when the muzzle
   * rides a supplied transform instead of a bone.
   *
   * @implemented
   * @carbon
   * @param {number} muzzleID The muzzle slot.
   * @returns {number} The bone id, or INVALID_INDEX.
   */
  GetPerMuzzleBoneID(muzzleID)
  {
    if (muzzleID >= 0 && muzzleID < EveTurretFiringFX.MUZZLE_COUNT_MAX) return this._perMuzzleData[muzzleID].muzzlePositionBoneID;
    return EveTurretFiringFX.INVALID_INDEX;
  }

  /**
   * Whether the burst repeats instead of ending when the firing duration
   * elapses.
   *
   * @implemented
   * @carbon
   * @returns {boolean} The isLoopFiring flag.
   */
  IsLooping()
  {
    return this.isLoopFiring;
  }

  /**
   * Sets whether the stretch elements draw their destination end, which is the
   * impact on the target.
   *
   * @implemented
   * @carbon
   * @param {boolean} display Whether the destination end is drawn.
   */
  SetDisplayDestObject(display)
  {
    this._displayDestObject = !!display;
  }

  /**
   * Whether the stretch elements draw their destination end.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Whether the destination end is drawn.
   */
  GetDisplayDestObject()
  {
    return this._displayDestObject;
  }

  /**
   * Sets whether the stretch elements draw their source end, which is the muzzle
   * flash.
   *
   * @implemented
   * @carbon
   * @param {boolean} display Whether the source end is drawn.
   */
  SetDisplaySourceObject(display)
  {
    this._displaySourceObject = !!display;
  }

  /**
   * Whether the stretch elements draw their source end.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Whether the source end is drawn.
   */
  GetDisplaySourceObject()
  {
    return this._displaySourceObject;
  }

  /**
   * Forwards a named variable to stretches exposing Carbon's controller-owner interface.
   *
   * @implemented
   * @carbon
   * @param {string} name The variable name.
   * @param {number} value The variable value.
   */
  SetControllerVariable(name, value)
  {
    for (let i = 0; i < this.stretch.length; i++)
    {
      const stretch = this.stretch[i];
      if (stretch && blue.classes.QueryThisInterface(stretch, ITr2ControllerOwner, stretch.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) !== null)
      {
        stretch.SetControllerVariable(name, value);
      }
    }
  }

  /**
   * Forwards a named event to stretches exposing Carbon's controller-owner interface.
   *
   * @implemented
   * @carbon
   * @param {string} name The event name.
   */
  HandleControllerEvent(name)
  {
    for (let i = 0; i < this.stretch.length; i++)
    {
      const stretch = this.stretch[i];
      if (stretch && blue.classes.QueryThisInterface(stretch, ITr2ControllerOwner, stretch.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) !== null)
      {
        stretch.HandleControllerEvent(name);
      }
    }
  }

  /**
   * Starts controllers on stretches exposing Carbon's controller-owner interface.
   *
   * @implemented
   * @carbon
   */
  StartControllers()
  {
    for (let i = 0; i < this.stretch.length; i++)
    {
      const stretch = this.stretch[i];
      if (stretch && blue.classes.QueryThisInterface(stretch, ITr2ControllerOwner, stretch.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) !== null)
      {
        stretch.StartControllers();
      }
    }
  }

  /**
   * Carbon EveTurretFiringFX::GetDebugOptions (cpp:862-881): forwards to every
   * debug-renderable stretch element, then to the source and destination
   * observers.
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */
  GetDebugOptions(options)
  {
    for (let i = 0; i < this.stretch.length; i++)
    {
      const stretch = this.stretch[i];
      const debugRenderable = BeClasses.DynamicCast(stretch, ITr2DebugRenderable);
      if (debugRenderable)
      {
        debugRenderable.GetDebugOptions(options);
      }
    }

    if (this.sourceObserver !== null)
    {
      this.sourceObserver.GetDebugOptions(options);
    }

    if (this.destinationObserver !== null)
    {
      this.destinationObserver.GetDebugOptions(options);
    }
  }

  /**
   * Carbon EveTurretFiringFX::RenderDebugInfo (cpp:883-902): forwards to every
   * debug-renderable stretch element, then to the source and destination
   * observers.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    for (let i = 0; i < this.stretch.length; i++)
    {
      const stretch = this.stretch[i];
      const debugRenderable = BeClasses.DynamicCast(stretch, ITr2DebugRenderable);
      if (debugRenderable)
      {
        debugRenderable.RenderDebugInfo(renderer);
      }
    }

    if (this.sourceObserver !== null)
    {
      this.sourceObserver.RenderDebugInfo(renderer);
    }

    if (this.destinationObserver !== null)
    {
      this.destinationObserver.RenderDebugInfo(renderer);
    }
  }

  /**
   * Carbon EveTurretFiringFX::RegisterComponents (cpp:739-752): forwards the
   * stretch elements. Gate m_display && m_isFiring.
   *
   * @implemented
   * @carbon
   */
  RegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry && this.display && this.isFiring)
    {
      for (let i = 0; i < this.stretch.length; i++)
      {
        const element = this.stretch[i];
        if (element && blue.classes.QueryThisInterface(element, EveEntity, element.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) !== null) element.Register(registry);
      }
    }
  }

  /**
   * Carbon EveTurretFiringFX::UnRegisterComponents (cpp:755-768): forwards
   * the stretch elements; no display/isFiring re-check.
   *
   * @implemented
   * @carbon
   */
  UnRegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry)
    {
      for (let i = 0; i < this.stretch.length; i++)
      {
        const element = this.stretch[i];
        if (element && blue.classes.QueryThisInterface(element, EveEntity, element.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) !== null) element.UnRegister(registry);
      }
    }
  }

  /**
   * Records which surface the shot lands on and, only when it changes, sends the
   * matching Impact_On switch value to the destination observer's audio emitter;
   * anything other than armor or hull is sent as Shield, including
   * IMPACT_INVALID. JS resolves the nominal emitter type through Audio registration.
   *
   * @adapted ITr2AudEmitter belongs to the audio layer, which this layer does not import: its constructor is looked up
   *   by registered name for the cast, and no switch is sent when it is not registered
   * @carbon
   * @param {number} configuration An ImpactConfiguration value.
   */
  SetImpactConfiguration(configuration)
  {
    if (configuration !== this._impactConfiguration)
    {
      const observer = this.destinationObserver ? this.destinationObserver.GetObserver() : null;
      const contract = getRegisteredConstructor("ITr2AudEmitter");
      const emitter = contract ? BeClasses.DynamicCast(observer, contract) : null;
      const value = configuration === EveTurretFiringFX.ImpactConfiguration.IMPACT_ARMOR
        ? "Armor"
        : configuration === EveTurretFiringFX.ImpactConfiguration.IMPACT_HULL ? "Hull" : "Shield";
      if (emitter) emitter.SetSwitch("Impact_On", value);
    }
    this._impactConfiguration = configuration;
  }

  /**
   * Native muzzle-count limit exposed as an enum-shaped constant.
   * @type {Readonly<{MUZZLECOUNT_MAX: number}>}
   * @carbon
   */
  static MaxMuzzleCount = Object.freeze({
    MUZZLECOUNT_MAX: 12,
  });

  /**
   * Maximum number of per-muzzle records maintained by the effect.
   * @type {number}
   */
  static MUZZLE_COUNT_MAX = EveTurretFiringFX.MaxMuzzleCount.MUZZLECOUNT_MAX;

  /**
   * Sentinel selecting every muzzle or identifying an unbound muzzle bone.
   * @type {number}
   */
  static INVALID_INDEX = 0xffffffff;

  /**
   * Native impact-configuration values exposed for callers.
   * @type {typeof ImpactConfiguration}
   */
  static ImpactConfiguration = ImpactConfiguration;

  /**
   * Identity transform used when a muzzle transform is unavailable.
   * @type {Float32Array}
   */
  static _identity = mat4.create();

  /**
   * Shared translation-matrix scratch for updating the destination observer.
   * @type {Float32Array}
   */
  static _destinationTransform = mat4.create();
  /**
   * Shared vector scratch for averaging the positions of started muzzles.
   * @type {Float32Array}
   */
  static _startPosition = vec3.create();

  /**
   * Shared vector scratch for estimating the active muzzle group's center.
   * @type {Float32Array}
   */
  static _center = vec3.create();

  /**
   * Carbon EveTurretFiringFX::PerMuzzleData (private, EveTurretFiringFX.h:185-197).
   *
   * @carbon
   */
  static PerMuzzleData = EveTurretFiringFXPerMuzzleData;


  /**
   * Reads one named controller variable.
   *
   * @adapted Returns a value or null in place of Carbon's boolean plus float output.
   * @param {string} _name The variable's name.
   * @returns {number|null} Its value, or null when no controller exposes it.
   * @carbon
   * @delegates ITr2ControllerOwner#GetControllerValueByName
   */
  GetControllerValueByName(_name)
  {
    return ITr2ControllerOwner.prototype.GetControllerValueByName.call(this, _name);
  }

  /**
   * Names the roots a dynamic binding path may start from.
   *
   * Carbon's default contributes the owner itself, and so does this one: an
   * object with no other roots to offer is still a binding root.
   *
   * @adapted Writes the receiver into a JavaScript object map and returns that map.
   * @param {object} out Caller-owned map, mutated in place.
   * @returns {object} The same map.
   * @carbon
   * @delegates ITr2ControllerOwner#GetBindingRoots
   */
  GetBindingRoots(out)
  {
    return ITr2ControllerOwner.prototype.GetBindingRoots.call(this, out);
  }

  /**
   * Adopts a controller, however it arrived - SOF, a resource, or code.
   *
   * @implemented
   * @param {object} _controller An `ITr2Controller`.
   * @carbon
   * @returns {void}
   * @delegates ITr2ControllerOwner#AddController
   */
  AddController(_controller)
  {
    return ITr2ControllerOwner.prototype.AddController.call(this, _controller);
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

// Native exposure includes the concrete class itself; JS has no implicit self mapping.

// EveTurretFiringFX_Blue.cpp: native exposure.
