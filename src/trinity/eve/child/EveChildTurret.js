import { BeClasses } from "#exposure/registry";
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildTurret.h
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildTurret.cpp
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildTurret_Blue.cpp
import { exposure as be } from "#be";
import { ITr2PoseModifier } from "../../core/animation/ITr2PoseModifier.js";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { meta, type } from "#schema";
import { IsMatch, blue, BlueClasses } from "#blue";
import { TriBatchType } from "#consts/graphics";
import { EveChildMesh } from "./EveChildMesh.js";
import { EveEntity } from "../EveEntity.js";
import { EveComponentType } from "../EntityComponents.js";
import { IEveUnboundedRenderable } from "../IEveUnboundedRenderable.js";
import { Tr2GrannyAnimation } from "../../core/animation/Tr2GrannyAnimation.js";
import { SendEventToAudEmitter } from "../../core/variable/TriObserverLocal.js";
import { EveTurretAiming } from "../attachment/turrets/EveTurretAiming.js";
import { EveTurretFiringFX } from "../attachment/turrets/EveTurretFiringFX.js";
import { EveTurretSet } from "../attachment/turrets/EveTurretSet.js";
import { EveTurretTarget } from "../attachment/turrets/EveTurretTarget.js";
import { TriGeometryResSkeletonData } from "../../resources/geometry/TriGeometryResSkeletonData.js";
import { Tr2QuadRenderer } from "../../core/Tr2QuadRenderer/index.js";

// Carbon file-scope constants (EveChildTurret.cpp:12-16).
const INVALID_BONE_INDEX = 0xffffffff;
const TRACKING_FADE_TIME = 1;

const MUZZLE_TRANSFORM_SCRATCH = mat4.create();
const FIRE_SOURCE_SCRATCH = vec3.create();
const FIRE_POSITION_SCRATCH = vec3.create();
const TARGET_OS_SCRATCH = vec3.create();
const INVERSE_WORLD_SCRATCH = mat4.create();


/**
 * A single animated turret living as a space-object child: it owns its
 * target tracker, sysbone aiming, deploy/pack/fire animation state machine,
 * firing effect and movement audio. Implements the ITr2PoseModifier contract
 * (ModifyPose) and registers itself on its own animation updater, so the
 * barrels aim inside the sampled pose. Implements IEveUnboundedRenderable for
 * its firing effect, which reaches the target outside the owner's bounds, so
 * the scene draws it while the owner is culled or impostored. Carbon
 * instantiates it only from serialized scene data - SOF never constructs one.
 */
@be.define({
  name: "EveChildTurret",
  // A fresh copy of firingEffectResPath, loaded by this turret alone (EveChildTurret.cpp:56; BlueResMan.cpp:766-775).
  boundaries: [
    "_firingEffect"
  ],
  // EveChildTurret.h:16-19: the C++ base list, in Carbon's order.
  inherit: [ EveChildMesh, ITr2PoseModifier, IEveUnboundedRenderable ],
  // EveChildTurret_Blue.cpp:13-108, in Carbon's order.
  members: [
    [ be.ATTR, "isOnline", be.READWRITE ],
    [ be.ATTR, "trackingInfluence", be.READ ],
    [ be.ATTR, "maxTrackingTime", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "state", be.READ | be.PERSIST ],
    [ be.PROP, "targetObject" ],
    [ be.ATTR, "target", be.READ ],
    [ be.ATTR, "sysBoneHeight", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sysBonePitchFactor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sysBonePitchOffset", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sysBonePitchMin", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sysBonePitchMax", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sysBonePitch01Factor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sysBonePitch01Offset", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sysBonePitch02Factor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sysBonePitch02Offset", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sysBonePitch03Factor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sysBonePitch03Offset", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxCyclingFirePos", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "cyclingFireGroupCount", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "currentCyclingFiresPos", be.READ ],
    [ be.ATTR, "firingEffect", be.HIDDEN, "_firingEffect" ],
    [ be.PROP, "firingEffect" ],
    [ be.ATTR, "firingEffectResPath", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "impactSize", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR_CHOOSER, "impactBehaviour", be.READWRITE | be.NOTIFY | be.PERSIST | be.ENUM, "trinity.ImpactBehaviour" ],
    [ be.ATTR, "turretMovementObserver", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "playMovementSound", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "idleToTargetingMovementAudioEvent", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "targetingToIdleMovementAudioEvent", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "EnterStateDeactive", be.WRAP ],
    [ be.METHOD, "EnterStateIdle", be.WRAP ],
    [ be.METHOD, "EnterStateTargeting", be.WRAP ],
    [ be.METHOD, "EnterStateFiring", be.WRAP ],
    [ be.METHOD, "EnterStateReloading", be.WRAP ],
    [ be.METHOD, "ForceStateDeactive", be.WRAP ],
    [ be.METHOD, "ForceStateTargeting", be.WRAP ],
    [ be.METHOD, "GetFiringBoneWorldTransform", be.WRAP ],
    [ be.METHOD, "SetControllerVariable", be.WRAP ],
    [ be.METHOD, "StartControllers", be.WRAP ]
  ],
  chainTo: EveChildMesh
})
export class EveChildTurret extends EveChildMesh
{

  /** Indicates if the turret is active; runtime toggle, not persisted. */
  @type.boolean
  isOnline = true;

  /** How much tracking is currently applied; runtime-derived. */
  @type.float32
  trackingInfluence = 0;

  /** How long tracking takes to fade in - and its influence ceiling. */
  @type.float32
  maxTrackingTime = 1;

  /** State of the turret (persisted but not editable). */
  @type.int32
  state = EveTurretSet.State.STATE_IDLE;


  /** m_aiming.m_sysBoneHeight (float) [READWRITE, PERSIST] */
  @type.float32
  sysBoneHeight = 1;

  /** m_aiming.m_sysBonePitchFactor (float) [READWRITE, PERSIST] */
  @type.float32
  sysBonePitchFactor = 1;

  /** m_aiming.m_sysBonePitchOffset (float) [READWRITE, PERSIST], in degrees */
  @type.float32
  sysBonePitchOffset = 0;

  /** m_aiming.m_sysBonePitchMin (float) [READWRITE, PERSIST], in degrees */
  @type.float32
  sysBonePitchMin = 0;

  /** m_aiming.m_sysBonePitchMax (float) [READWRITE, PERSIST], in degrees */
  @type.float32
  sysBonePitchMax = 90;

  /** m_aiming.m_sysBonePitch01Factor (float) [READWRITE, PERSIST] */
  @type.float32
  sysBonePitch01Factor = 1;

  /** m_aiming.m_sysBonePitch01Offset (float) [READWRITE, PERSIST], in degrees */
  @type.float32
  sysBonePitch01Offset = 0;

  /** m_aiming.m_sysBonePitch02Factor (float) [READWRITE, PERSIST] */
  @type.float32
  sysBonePitch02Factor = 1;

  /** m_aiming.m_sysBonePitch02Offset (float) [READWRITE, PERSIST], in degrees */
  @type.float32
  sysBonePitch02Offset = 0;

  /** m_aiming.m_sysBonePitch03Factor (float) [READWRITE, PERSIST] */
  @type.float32
  sysBonePitch03Factor = 1;

  /** m_aiming.m_sysBonePitch03Offset (float) [READWRITE, PERSIST], in degrees */
  @type.float32
  sysBonePitch03Offset = 0;

  /** If greater than one, firing cycles through this many muzzle groups. */
  @type.uint32
  maxCyclingFirePos = 1;

  /** The number of muzzles in one cycle group, usually one. */
  @type.uint32
  cyclingFireGroupCount = 1;

  /** Current muzzle id due to cycling; runtime-derived. */
  @type.uint32
  currentCyclingFiresPos = 0;

  /** Hidden native backing member m_firingEffect (protected, h:139); not persisted (EveChildTurret_Blue.cpp:42).
   * Carbon: EveChildTurret::m_firingEffect (trinity/trinity/Eve/SpaceObject/Children/EveChildTurret.h:139); MAP_ATTRIBUTE (trinity/trinity/Eve/SpaceObject/Children/EveChildTurret_Blue.cpp:42).
   */

  /** Carbon: m_firingEffect (trinity/trinity/Eve/SpaceObject/Children/EveChildTurret.h:139).
   * A boundary member: a firing effect set here is ended with the turret's.
   */
  @type.object.ref("EveTurretFiringFX")
  _firingEffect = null;

  /**
   * Carbon MAP_PROPERTY "firingEffect" over GetFiringEffect/SetFiringEffect
   * (EveChildTurret_Blue.cpp:43): the setter transfers registration and binds
   * the muzzle joints.
   *
   * @returns {EveTurretFiringFX|null} The firing effect, from GetFiringEffect.
   * @implemented
   */
  @type.rootRef("EveTurretFiringFX")
  get firingEffect()
  {
    return this.GetFiringEffect();
  }

  /**
   * Transfers registration and binds the replacement's authored muzzle joints.
   *
   * @param {EveTurretFiringFX|null} value The replacement firing effect, passed to SetFiringEffect.
   * @implemented
   */
  set firingEffect(value)
  {
    this.SetFiringEffect(value);
  }

  /**
   * Carbon MAP_PROPERTY "targetObject" over GetTargetObject/SetTargetObject
   * (EveChildTurret_Blue.cpp:22); validation stays with EveTurretTarget.
   *
   * @returns {object|null} The tracked targetable, from GetTargetObject.
   * @implemented
   */
  @type.rootRef("ITriTargetable")
  get targetObject()
  {
    return this.GetTargetObject();
  }

  /**
   * Offers the replacement to the turret target and leaves a firing state on clear.
   *
   * @param {object|null} value The replacement targetable, passed to SetTargetObject.
   * @implemented
   */
  set targetObject(value)
  {
    this.SetTargetObject(value);
  }

  /** A res path to the redfile containing the primary firing effect. */


  @type.path("object")
  firingEffectResPath = "";

  /** Size of impacts; no impact when 0 or less. */


  @type.float32
  impactSize = 0;

  /**
   * What the impacts should hit (an ImpactBehaviour value).
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObject/Children/EveChildTurret_Blue.cpp:47); chooser ImpactBehaviourChooser (trinity/trinity/Eve/Turret/EveTurretSet_Blue.cpp:34).
   */
  @type.int32
  @type.enum("trinity.ImpactBehaviour")
  impactBehaviour = EveTurretTarget.ImpactBehaviour.DAMAGE_LOCATOR;

  /** The observer for turret movement sounds; positioned automatically. */
  @type.object.ref("TriObserverLocal")
  turretMovementObserver = null;

  /** Whether mechanical movement sounds play when events are authored. */
  @type.boolean
  playMovementSound = true;

  /** Audio event for mechanical noise when moving from idle to targeting. */
  @type.wstring
  idleToTargetingMovementAudioEvent = "";

  /** Audio event for mechanical noise when moving from targeting to idle. */
  @type.wstring
  targetingToIdleMovementAudioEvent = "";

  // Carbon m_target: created in the constructor with fade-on-locator-change
  // enabled (EveChildTurret.cpp:26-27); Blue exposes it READ-only.

  /** m_target (EveTurretTargetPtr) [READ] */
  @type.object.ref("EveTurretTarget")
  target = new EveTurretTarget();

  /** @carbon */
  _aiming = new EveTurretAiming();

  // Carbon m_systemBoneID[SYSBONE_MAX], all INVALID until geometry arrives.
  /** @carbon */
  _systemBoneID = new Array(EveTurretAiming.SystemBones.SYSBONE_MAX).fill(INVALID_BONE_INDEX);

  /** @carbon */
  _trackingInfluenceDelta = 0;

  /** @carbon */
  _delayToFadeOutTracking = 0;

  /** @carbon */
  _delayToFadeInTracking = 0;

  // Carbon m_hookedUpdater: the updater our pose modifier is registered on,
  // so a swap unhooks the old one (EveChildTurret.h:119, cpp:720-728).
  /** @carbon */
  _hookedUpdater = null;

  /** @carbon */
  _recheckTimeLeft = -1;

  /** @carbon */
  _firingEffectMuzzlePosSet = false;

  /** @carbon */
  _cachedGeometryRes = null;

  /** The current load, as BlueAsyncRes's m_loadCbId; a completion holding an older number is stale. */
  _loadCbId = 0;

  /** State calls made while a firing-effect load is in flight, replayed once it installs; null when none is loading. */
  _pendingFiringEffectCalls = null;

  /**
   * Enables target fading when the turret's locator changes.
   */
  constructor()
  {
    super();
    this.target.SetFadeOnLocatorChange(true);
    // Carbon's ctor also calls PrepareResources(); the browser runtime's
    // resource lifecycle is not ported yet and has no per-child prepare hook.
  }

  /**
   * The turret's target tracker (Carbon exposes it as the READ attribute "target").
   *
   * @returns {EveTurretTarget} The target tracker.
   * @implemented
   */
  GetTarget()
  {
    return this.target;
  }

  /**
   * The shared sysbone aiming math, synced from this turret's flat tuning
   * fields - the same object shape EveTurretSet.GetAiming returns.
   *
   * @returns {EveTurretAiming} The aiming object, synced from this turret's fields.
   * @adapted Carbon's by-value embed becomes an accessor; the flat Blue schema is preserved
   *   on this class.
   */
  GetAiming()
  {
    const aiming = this._aiming;
    aiming.sysBoneHeight = this.sysBoneHeight;
    aiming.sysBonePitchOffset = this.sysBonePitchOffset;
    aiming.sysBonePitchFactor = this.sysBonePitchFactor;
    aiming.sysBonePitchMin = this.sysBonePitchMin;
    aiming.sysBonePitchMax = this.sysBonePitchMax;
    aiming.sysBonePitch01Offset = this.sysBonePitch01Offset;
    aiming.sysBonePitch01Factor = this.sysBonePitch01Factor;
    aiming.sysBonePitch02Offset = this.sysBonePitch02Offset;
    aiming.sysBonePitch02Factor = this.sysBonePitch02Factor;
    aiming.sysBonePitch03Offset = this.sysBonePitch03Offset;
    aiming.sysBonePitch03Factor = this.sysBonePitch03Factor;
    return aiming;
  }

  /**
   * Passes authored impact data into the target tracker and resolves an
   * authored firing-effect path when no inline effect won at load time
   * (Carbon EveChildTurret.cpp:48-60). Adapted: JS LoadObject completes
   * asynchronously; calls needing the new effect wait for that completion.
   *
   * @returns {boolean} The result of EveChildMesh.Initialize.
   * @adapted async browser I/O: LoadObject completes later, so the effect is installed when the load finishes.
   * @carbon
   */
  Initialize()
  {
    this.target.SetImpactBehaviour(this.impactSize, this.impactBehaviour);
    if (!this._firingEffect && this.firingEffectResPath)
    {
      this._LoadFiringEffectFromPath();
    }
    return super.Initialize();
  }

  /**
   * Re-syncs the tracker's impact data and reloads the firing effect when
   * the notifying fields change (Carbon cpp:61-72; the path reload has no
   * inline-effect guard, unlike Initialize). A cleared path does nothing.
   *
   * @param {*} [value] The changed member, matched with IsMatch against the impact fields and firingEffectResPath.
   * @returns {boolean} The result of EveChildMesh._OnNotifyMember.
   * @adapted the firing effect loads asynchronously (_LoadFiringEffectFromPath)
   *   where Carbon's LoadObject is synchronous.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(value = null)
  {
    if (IsMatch(value, "impactSize") || IsMatch(value, "impactBehaviour"))
    {
      this.target.SetImpactBehaviour(this.impactSize, this.impactBehaviour);
    }
    if (IsMatch(value, "firingEffectResPath") && this.firingEffectResPath)
    {
      this._LoadFiringEffectFromPath();
    }
    return super._OnNotifyMember(value);
  }

  /**
   * Drops a load still in flight and the calls waiting for its effect; the effect is ended when it arrives.
   * Modelled on: BlueAsyncRes::CancelPendingLoad (blue/src/BlueAsyncRes.cpp:234-255)
   *
   * @adapted the number is this object's own counter and only goes up; Carbon's comes from its queue and returns to 0.
   * @returns {void}
   */
  CancelPendingLoad()
  {
    this._loadCbId++;
    this._pendingFiringEffectCalls = null;
  }

  /**
   * The typed LoadObject<EveTurretFiringFX> calls in Carbon cpp:56 and :69.
   *
   * @adapted JS loads asynchronously, so an effect whose load was cancelled is
   *   ended, a reload keeps the calls waiting for the load it replaces, and
   *   native forwarding/state calls resume after installation. Failure installs
   *   null, as the native typed load does; the prior effect remains registered
   *   until its replacement arrives.
   */
  async _LoadFiringEffectFromPath()
  {
    const pending = this._pendingFiringEffectCalls ?? [];
    this.CancelPendingLoad();
    this._pendingFiringEffectCalls = pending;
    const loadCbId = this._loadCbId;
    const path = this.firingEffectResPath;
    const object = await blue.resMan.LoadObject(path);
    if (loadCbId !== this._loadCbId)
    {
      if (object) object.Destruct();
      return;
    }
    this.SetFiringEffect(BeClasses.DynamicCast(object, EveTurretFiringFX));
  }

  /**
   * Registers this turret as an unbounded renderable, then the firing effect's
   * entity half, when displayed (Carbon cpp:73-86).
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
      registry.RegisterComponent(EveComponentType.UnboundedRenderable, this);

      // Carbon's BlueCastPtr<EveEntity>, a silent QueryThisInterface (cpp:81).
      const entity = this._firingEffect ? BeClasses.QueryThisInterface(this._firingEffect, EveEntity, this._firingEffect.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
      if (entity) entity.Register(registry);
    }
  }

  /**
   * Unregisters the firing effect's entity half; not display-gated (Carbon cpp:87-98).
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
      // Carbon's BlueCastPtr<EveEntity>, a silent QueryThisInterface (cpp:93).
      const entity = this._firingEffect ? BeClasses.QueryThisInterface(this._firingEffect, EveEntity, this._firingEffect.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
      if (entity) entity.UnRegister(registry);
    }
  }

  /**
   * Sync-side frame update (Carbon cpp:128-181): looping-effect retarget
   * recheck every two seconds while firing, firing-effect sync update, the
   * target tracker fed from the effect's start position (or this world
   * translation), and the movement observer following the world transform.
   *
   * @param {object} updateContext Scene-wide EveUpdateContext; supplies the frame delta time.
   * @param {object} params EveChildUpdateParams, passed to the mesh update.
   * @returns {undefined} The result of EveChildMesh.UpdateSyncronous, which returns nothing.
   * @implemented
   * @carbon
   */
  UpdateSyncronous(updateContext, params)
  {
    const deltaT = updateContext.GetDeltaT();

    if (this._firingEffect)
    {
      this._firingEffect.SetDisplaySourceObject(this.IsVisible(updateContext));
    }

    this.UpdateCachedGeometryData();

    if (this._firingEffect)
    {
      if (this._firingEffect.IsLooping() && this.state === EveChildTurret.State.STATE_FIRING)
      {
        this._recheckTimeLeft -= deltaT;
        if (this._recheckTimeLeft < 0)
        {
          vec3.set(FIRE_SOURCE_SCRATCH,
            this.worldTransform[12], this.worldTransform[13], this.worldTransform[14]);
          const closestLocator = this.target.FindClosestLocator(FIRE_SOURCE_SCRATCH, FIRE_POSITION_SCRATCH);
          if (closestLocator >= 0 && closestLocator !== this.target.GetLocator())
          {
            this.SetupFiringState();
          }
          this._recheckTimeLeft = 2;
        }
      }
      this._firingEffect.UpdateSynchronous(updateContext);
    }

    vec3.set(FIRE_POSITION_SCRATCH,
      this.worldTransform[12], this.worldTransform[13], this.worldTransform[14]);
    if (this._firingEffect)
    {
      this._firingEffect.GetStartPosition(FIRE_POSITION_SCRATCH);
    }
    this.target.Update(deltaT, FIRE_POSITION_SCRATCH);

    if (this.mesh && this.turretMovementObserver)
    {
      this.turretMovementObserver.Update(this.worldTransform);
    }
    return super.UpdateSyncronous(updateContext, params);
  }

  /**
   * Async-side frame update (Carbon cpp:183-262): tracking-influence fades
   * (clamped to [0, maxTrackingTime]), the base mesh update, then muzzle
   * transforms and target end position onto the firing effect - with the
   * late muzzle fallback to the turret root until geometry loads.
   *
   * @param {object} updateContext Scene-wide EveUpdateContext; supplies the frame delta time.
   * @param {object} params EveChildUpdateParams, passed to the mesh update.
   * @returns {Float32Array} The world transform returned by EveChildMesh.UpdateAsyncronous.
   * @implemented
   * @carbon
   */
  UpdateAsyncronous(updateContext, params)
  {
    const deltaT = updateContext.GetDeltaT();

    if (this._trackingInfluenceDelta !== 0)
    {
      this.trackingInfluence += this._trackingInfluenceDelta * deltaT;
      if (this.trackingInfluence > this.maxTrackingTime)
      {
        this.trackingInfluence = this.maxTrackingTime;
        this._trackingInfluenceDelta = 0;
      }
      else if (this.trackingInfluence < 0)
      {
        this.trackingInfluence = 0;
        this._trackingInfluenceDelta = 0;
      }
    }

    if (this._delayToFadeOutTracking > 0)
    {
      this._delayToFadeOutTracking -= deltaT;
      if (this._delayToFadeOutTracking <= 0)
      {
        this._delayToFadeOutTracking = 0;
        this._trackingInfluenceDelta = -1 / TRACKING_FADE_TIME;
      }
    }

    if (this._delayToFadeInTracking > 0)
    {
      this._delayToFadeInTracking -= deltaT;
      if (this._delayToFadeInTracking <= 0)
      {
        this._delayToFadeInTracking = 0;
        this._trackingInfluenceDelta = 1 / TRACKING_FADE_TIME;
      }
    }


    const result = super.UpdateAsyncronous(updateContext, params);

    if (this._firingEffect)
    {
      if (this.mesh)
      {
        for (let muzzle = 0; muzzle < this._firingEffect.GetPerMuzzleEffectCount(); muzzle++)
        {
          this.GetFiringBoneWorldTransform(muzzle, MUZZLE_TRANSFORM_SCRATCH);
          this._firingEffect.SetMuzzleTransform(muzzle, MUZZLE_TRANSFORM_SCRATCH);
        }
        this._firingEffectMuzzlePosSet = true;
      }

      this._firingEffect.SetEndPosition(this.target.GetTargetPosition());

      if (this._firingEffect.UpdateAsynchronous(updateContext))
      {
        if (!this._firingEffectMuzzlePosSet)
        {
          for (let muzzle = 0; muzzle < this._firingEffect.GetPerMuzzleEffectCount(); muzzle++)
          {
            this._firingEffect.SetMuzzleTransform(muzzle, this.worldTransform);
          }
          this._firingEffectMuzzlePosSet = true;
        }
        this._firingEffect.SetDisplayDestObject(this.target.ShowDestObject());
      }
    }
    return result;
  }

  /**
   * Forwards visibility to the firing effect when displayed (Carbon cpp:264-272).
   *
   * @param {object} updateContext Scene-wide EveUpdateContext, passed to the mesh and the firing effect.
   * @param {mat4} parentTransform Parent-to-world transform, passed to the mesh.
   * @param {number} parentLod LOD of the owner space object, passed to the mesh.
   * @returns {boolean} The mesh's visibility from EveChildMesh.UpdateVisibility.
   * @implemented
   * @carbon
   */
  UpdateVisibility(updateContext, parentTransform, parentLod)
  {
    const result = super.UpdateVisibility(updateContext, parentTransform, parentLod);
    if (this.display && this._firingEffect)
    {
      this._firingEffect.UpdateVisibility(updateContext);
    }
    return result;
  }

  /**
   * Carbon RegisterWithQuadRenderer (cpp:274-282): the mesh's registration,
   * then the firing effect's.
   *
   * The base call reaches EveSpaceObjectChild's no-op: EveChildMesh's own
   * override (EveChildMesh.cpp:1439-1445, forwarding to its attachments) is
   * not ported yet.
   *
   * @implemented
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer.
   * @carbon
   */
  RegisterWithQuadRenderer(quadRenderer)
  {
    super.RegisterWithQuadRenderer(quadRenderer);

    if (this._firingEffect)
    {
      this._firingEffect.RegisterWithQuadRenderer(quadRenderer);
    }
  }

  /**
   * Carbon's IEveUnboundedRenderable override (cpp:284-290):
   * the firing effect's renderables while displayed. The scene collects them,
   * not the owner's gather.
   *
   * @implemented
   * @param {Array<ITr2Renderable>} renderables The scene's renderables, appended to.
   * @carbon
   */
  GetUnboundedRenderables(renderables)
  {
    if (this.display && this._firingEffect)
    {
      this._firingEffect.GetRenderables(renderables);
    }
  }

  /**
   * Carbon's IEveUnboundedRenderable override (cpp:292-298):
   * the firing effect's quads while displayed.
   *
   * @implemented
   * @param {TriFrustum} frustum The scene's update frustum.
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer.
   * @carbon
   */
  AddUnboundedQuads(frustum, quadRenderer)
  {
    if (this.display && this._firingEffect)
    {
      this._firingEffect.AddQuadsToQuadRenderer(frustum, quadRenderer);
    }
  }

  /**
   * Rebuilds the cached sysbone/muzzle lookups when the geometry resource
   * changes (Carbon cpp:300-313).
   *
   * @implemented
   * @carbon
   */
  UpdateCachedGeometryData()
  {
    const geometryRes = this.GetGeometryRes();
    if (geometryRes === this._cachedGeometryRes) return;
    this.ReleaseCachedGeometryData();
    if (geometryRes && geometryRes.IsGood())
    {
      this.BuildCachedGeometryData(geometryRes);
      this._cachedGeometryRes = geometryRes;
    }
  }

  /**
   * Finds the system bones in the model skeleton, wires the firing effect's
   * muzzle bones, hooks the animation and forces the idle animation for the
   * current state (Carbon cpp:314-334; the sequencing is behavior).
   *
   * @param {object} geometryRes The geometry resource whose skeleton holds the system bones.
   * @implemented
   * @carbon
   */
  BuildCachedGeometryData(geometryRes)
  {
    if (geometryRes.GetSkeletonCount())
    {
      const skeletonData = geometryRes.GetSkeletonData(0);
      if (skeletonData)
      {
        for (let bone = 0; bone < EveTurretAiming.SystemBones.SYSBONE_MAX; bone++)
        {
          this._systemBoneID[bone] = TriGeometryResSkeletonData.prototype.FindJoint.call(skeletonData, EveTurretAiming.getSystemBoneName(bone));
        }
        this.InitializeFiringEffect();
      }
    }
    this.InitializeAnimation();
    this.ForceIdleAnimation();
  }

  /**
   * Drops the cached geometry link and the muzzle stamp (Carbon cpp:335-339).
   *
   * @implemented
   * @carbon
   */
  ReleaseCachedGeometryData()
  {
    this._cachedGeometryRes = null;
    this._firingEffectMuzzlePosSet = false;
  }

  /**
   * Go into state deactive: play the pack animation and stay inside the
   * ship (Carbon cpp:341-374; the STATE_FIRING case deliberately falls
   * through to STATE_TARGETING).

   *
   * @adapted defer this state transition while JS loads the firing effect.
   */
  @meta.ui({
    icon: "fa-bed",
    placement: "TOOLBAR"
  })
  EnterStateDeactive()
  {
    if (this._pendingFiringEffectCalls)
    {
      this._pendingFiringEffectCalls.push(() => this.EnterStateDeactive());
      return;
    }
    const State = EveChildTurret.State;
    switch (this.state)
    {
      case State.STATE_DEACTIVE:
        break;
      case State.STATE_IDLE:
      case State.STATE_RELOADING:
        this.trackingInfluence = 0;
        this.PlayAnimation("Pack", "Inactive");
        this._delayToFadeOutTracking = 0;
        break;
      case State.STATE_FIRING:
        if (this._firingEffect) this._firingEffect.StopFiring();
        // DON'T break, just continue with stopping things:
        // eslint-disable-next-line no-fallthrough
      case State.STATE_TARGETING:
        this._delayToFadeOutTracking = 0.0001;
        this.target.StopFireAtLocator();
        this.PlayAnimation("Pack", "Inactive", TRACKING_FADE_TIME);
        break;
      default:
        break;
    }
    this.state = State.STATE_DEACTIVE;
  }

  /**
   * Go into state idle: face the cannons forward (Carbon cpp:376-416).
   *
   * @adapted defer this state transition while JS loads the firing effect.
   */
  @meta.ui({
    icon: "fa-male",
    placement: "TOOLBAR"
  })
  EnterStateIdle()
  {
    if (this._pendingFiringEffectCalls)
    {
      this._pendingFiringEffectCalls.push(() => this.EnterStateIdle());
      return;
    }
    if (!this.isOnline) return;
    const State = EveChildTurret.State;
    switch (this.state)
    {
      case State.STATE_INVALID:
      case State.STATE_RELOADING:
        this.PlayAnimation("", "Active");
        break;
      case State.STATE_DEACTIVE:
        this.PlayAnimation("Deploy", "Active");
        this.trackingInfluence = 0;
        break;
      case State.STATE_IDLE:
        break;
      case State.STATE_TARGETING:
      case State.STATE_FIRING:
        this._delayToFadeOutTracking = 0.0001;
        this.target.StopFireAtLocator();
        if (this._firingEffect) this._firingEffect.StopFiring();
        this.PlayAnimation("", "Active", TRACKING_FADE_TIME);
        if (this.playMovementSound && this.targetingToIdleMovementAudioEvent)
        {
          this._SendMovementAudioEvent(this.targetingToIdleMovementAudioEvent);
        }
        break;
      default:
        break;
    }
    this.state = State.STATE_IDLE;
  }

  /**
   * Go into state targeting: face the cannons toward the enemy (Carbon cpp:418-457).
   *
   * @adapted defer this state transition while JS loads the firing effect.
   */
  @meta.ui({
    icon: "fa-crosshairs",
    placement: "TOOLBAR"
  })
  EnterStateTargeting()
  {
    if (this._pendingFiringEffectCalls)
    {
      this._pendingFiringEffectCalls.push(() => this.EnterStateTargeting());
      return;
    }
    if (!this.isOnline) return;
    const State = EveChildTurret.State;
    switch (this.state)
    {
      case State.STATE_DEACTIVE:
      {
        const animLength = this.PlayAnimation("Deploy", "Active", TRACKING_FADE_TIME);
        this._delayToFadeInTracking = animLength + 0.0001;
        break;
      }
      case State.STATE_IDLE:
      case State.STATE_RELOADING:
        this._delayToFadeInTracking = 0.0001;
        this.PlayAnimation("", "Active", TRACKING_FADE_TIME);
        break;
      case State.STATE_TARGETING:
        break;
      case State.STATE_FIRING:
        this.target.StopFireAtLocator();
        if (this._firingEffect) this._firingEffect.StopFiring();
        this.PlayAnimation("", "Active", 0);
        break;
      default:
        break;
    }
    this.state = State.STATE_TARGETING;
  }

  /**
   * Go into state firing (Carbon cpp:459-498): a looping effect already
   * firing only refreshes its move objects; otherwise the effect is stopped,
   * prepared (with muzzle cycling when configured) and pointed at the
   * target's impact surface.

   *
   * @adapted defer this state transition while JS loads the firing effect.
   */
  @meta.ui({
    icon: "fa-fire-alt",
    placement: "TOOLBAR"
  })
  EnterStateFiring()
  {
    if (this._pendingFiringEffectCalls)
    {
      this._pendingFiringEffectCalls.push(() => this.EnterStateFiring());
      return;
    }
    if (!this.SetupFiringState()) return;
    const State = EveChildTurret.State;

    if (this._firingEffect && this.state === State.STATE_FIRING)
    {
      if (this._firingEffect.IsLooping())
      {
        this._firingEffect.PrepareFiringEffectMoveObjects();
        return;
      }
      this._firingEffect.StopFiring();
    }

    if (this._firingEffect)
    {
      if (this.maxCyclingFirePos > 1)
      {
        this._firingEffect.PrepareFiring(0, this.currentCyclingFiresPos, this.cyclingFireGroupCount);
      }
      else
      {
        this._firingEffect.PrepareFiring(0);
      }
      this._firingEffect.SetImpactConfiguration(this.target.GetImpactConfiguration());
    }

    this.state = State.STATE_FIRING;
  }

  /**
   * Aims at the closest facing damage locator, advances muzzle cycling, and
   * starts the fire animation + tracker timing (Carbon cpp:500-554). The
   * locator search uses THIS turret's world translation; the tracker's fire
   * source deliberately uses the PARENT transform's translation.
   *
   * @returns {boolean} False while the turret is deactivated, otherwise true.
   * @implemented
   * @carbon
   */
  SetupFiringState()
  {
    const State = EveChildTurret.State;
    if (this.state === State.STATE_DEACTIVE)
    {
      return false;
    }
    vec3.set(FIRE_SOURCE_SCRATCH,
      this.worldTransform[12], this.worldTransform[13], this.worldTransform[14]);
    const closestLocator = this.target.FindClosestLocator(FIRE_SOURCE_SCRATCH, FIRE_POSITION_SCRATCH);

    if (this.maxCyclingFirePos > 1)
    {
      this.currentCyclingFiresPos += this.cyclingFireGroupCount;
      if (this.currentCyclingFiresPos >= this.maxCyclingFirePos * this.cyclingFireGroupCount)
      {
        this.currentCyclingFiresPos = 0;
      }
    }

    const effectTotalTime = this._firingEffect ? this._firingEffect.GetFiringDuration() : 0;
    const effectPeakTime = this._firingEffect ? this._firingEffect.GetFiringPeakTime() : 0;
    // Carbon cpp:529: m_parentData.transform, which EveChildMesh's update set to this child's world transform.
    const parentTransform = this._parentData.transform;
    vec3.set(FIRE_SOURCE_SCRATCH, parentTransform[12], parentTransform[13], parentTransform[14]);

    switch (this.state)
    {
      case State.STATE_IDLE:
      case State.STATE_RELOADING:
        this._delayToFadeInTracking = 0.0001;
        this.PlayAnimation(this._GetFireAnimationName(), "Active", this.maxTrackingTime);
        this.target.StartFireAtLocator(
          closestLocator, this.maxTrackingTime + effectPeakTime,
          effectTotalTime - effectPeakTime, FIRE_SOURCE_SCRATCH);
        break;
      case State.STATE_FIRING:
      case State.STATE_TARGETING:
        this.PlayAnimation(this._GetFireAnimationName(), "Active", this.maxTrackingTime);
        this.target.StartFireAtLocator(
          closestLocator, this.maxTrackingTime + effectPeakTime,
          effectTotalTime - effectPeakTime, FIRE_SOURCE_SCRATCH);
        break;
      default:
        break;
    }
    return true;
  }

  /**
   * Go into state reloading (Carbon cpp:556-587). Carbon's DEACTIVE case
   * comments "ignore" yet still stamps STATE_RELOADING at the end - that
   * quirk is preserved verbatim.
   *
   * @implemented
   */
  @meta.ui({
    icon: "fa-sync",
    placement: "TOOLBAR"
  })
  EnterStateReloading()
  {
    const State = EveChildTurret.State;
    switch (this.state)
    {
      case State.STATE_DEACTIVE:
        break;
      case State.STATE_INVALID:
      case State.STATE_IDLE:
      case State.STATE_RELOADING:
        this.PlayAnimation("Reload", "Active", 0);
        break;
      case State.STATE_TARGETING:
      case State.STATE_FIRING:
        this._delayToFadeOutTracking = 0.0001;
        this.target.StopFireAtLocator();
        if (this._firingEffect) this._firingEffect.StopFiring();
        this.PlayAnimation("Reload", "Active", TRACKING_FADE_TIME);
        break;
      default:
        break;
    }
    this.state = State.STATE_RELOADING;
  }

  /**
   * Force into state deactive: no animation transition, just flip (Carbon cpp:589-604).
   *
   * @implemented
   */
  ForceStateDeactive()
  {
    this.trackingInfluence = 0;
    this._delayToFadeOutTracking = 0;
    this.target.StopFireAtLocator();
    if (this._firingEffect) this._firingEffect.StopFiring();
    this.state = EveChildTurret.State.STATE_DEACTIVE;
    this.ForceIdleAnimation();
  }

  /**
   * Force-plays the idle loop matching the current state (Carbon cpp:606-629).
   *
   * @implemented
   * @carbon
   */
  ForceIdleAnimation()
  {
    const State = EveChildTurret.State;
    let idleAnimName = "";
    switch (this.state)
    {
      case State.STATE_DEACTIVE:
        idleAnimName = "Inactive";
        break;
      case State.STATE_IDLE:
      case State.STATE_RELOADING:
      case State.STATE_TARGETING:
      case State.STATE_FIRING:
        idleAnimName = "Active";
        break;
      default:
        break;
    }
    if (idleAnimName.length > 0)
    {
      this.PlayAnimation("", idleAnimName, 0);
    }
  }

  /**
   * Force into state targeting: tracking pinned to its ceiling, no transition (Carbon cpp:632-641).
   *
   * @implemented
   */
  ForceStateTargeting()
  {
    this.trackingInfluence = this.maxTrackingTime;
    this._trackingInfluenceDelta = 0;
    this.state = EveChildTurret.State.STATE_TARGETING;
    this.PlayAnimation("", "Active", 0);
  }

  /**
   * The world transform of a muzzle's firing bone, falling back to this
   * turret's world transform without a mesh or effect (Carbon cpp:643-659).
   *
   * @param {number} muzzle Index of the muzzle.
   * @param {mat4} out Receives the world transform.
   * @returns {mat4} The out matrix.
   * @implemented
   */
  GetFiringBoneWorldTransform(muzzle, out)
  {
    if (!this.mesh || !this._firingEffect)
    {
      return mat4.copy(out, this.worldTransform);
    }
    const boneID = this._firingEffect.GetPerMuzzleBoneID(muzzle);
    return this.GetTurretBoneTransform(boneID, out);
  }

  /**
   * Wires the firing effect's muzzle bones from the skeleton: bones named
   * GetFiringBoneName() + a two-digit 1-based index, e.g. Pos_Fire01
   * (Carbon cpp:677-710), after registering the effect with the global quad
   * renderer (cpp:684).
   *
   * @adapted Carbon's CCP_LOGERR for more firing bones than MUZZLECOUNT_MAX
   *   (cpp:692-695) is not reproduced; the count is clamped as Carbon clamps it.
   * @carbon
   */
  InitializeFiringEffect()
  {
    this._firingEffectMuzzlePosSet = false;
    if (!this._firingEffect) return;
    this._firingEffect.RegisterWithQuadRenderer(Tr2QuadRenderer.Instance());

    const geometryRes = this.GetGeometryRes();
    if (geometryRes && geometryRes.GetSkeletonCount())
    {
      const skeletonData = geometryRes.GetSkeletonData(0);
      if (skeletonData)
      {
        const muzzleCount = this._firingEffect.GetPerMuzzleEffectCount();
        const boneCount = Math.min(muzzleCount, EveChildTurret.MUZZLECOUNT_MAX);
        for (let muzzle = 0; muzzle < boneCount; muzzle++)
        {
          const boneName = `${this._firingEffect.GetFiringBoneName()}${String(muzzle + 1).padStart(2, "0")}`;
          this._firingEffect.SetMuzzleBoneID(muzzle, TriGeometryResSkeletonData.prototype.FindJoint.call(skeletonData, boneName));
        }
      }
    }
  }

  /**
   * Force-creates the animation updater BEFORE the base wiring, then hooks
   * this turret in as the updater's pose modifier, unhooking any previously
   * hooked updater on swap (Carbon cpp:712-729).
   *
   * @implemented
   * @carbon
   */
  InitializeAnimation()
  {
    if (!this.animationUpdater)
    {
      this.animationUpdater = new Tr2GrannyAnimation();
    }
    super.InitializeAnimation();

    if (this._hookedUpdater !== this.animationUpdater)
    {
      if (this._hookedUpdater && this._hookedUpdater.GetPoseModifier() === this)
      {
        this._hookedUpdater.SetPoseModifier(null);
      }
      this.animationUpdater.SetPoseModifier(this);
      this._hookedUpdater = this.animationUpdater;
    }
  }

  /**
   * Releases the turret's pose hook, firing effect and cached geometry.
   * Carbon: ~EveChildTurret (trinity/trinity/Eve/SpaceObject/Children/EveChildTurret.cpp:32-47).
   * @adapted Existing CleanUp also cancels deferred JS firing-effect completions.
   * @adapted Inherited ReleaseResources (EveChildMesh.cpp:1767-1775) owns baked-morph allocations and a constant buffer absent from this port.
   * @returns {void}
   */
  _Destructor()
  {
    this.CleanUp();
  }

  /**
   * Unhooks the pose modifier, stops the firing effect and drops cached geometry.
   * Carbon: trinity/trinity/Eve/SpaceObject/Children/EveChildTurret.cpp:32-44.
   *
   * @adapted Cancels pending JS resource completions and deferred calls so cleanup cannot resurrect the effect.
   * @param {object} [context] Legacy firing-effect update context.
   * @returns {void}
   */
  CleanUp(context = { currentTime: 0, deltaTime: 0 })
  {
    this.CancelPendingLoad();
    if (this._hookedUpdater && this._hookedUpdater.GetPoseModifier() === this)
    {
      this._hookedUpdater.SetPoseModifier(null);
    }
    this._hookedUpdater = null;
    if (this._firingEffect) this._firingEffect.CleanUp(context);
    this.ReleaseCachedGeometryData();
  }

  /**
   * The ITr2PoseModifier hook (Carbon cpp:731-755): poses every found
   * system bone toward the tracked target in turret space. Always passes
   * null for the pitch localTransform - only EveTurretSet uses the
   * behind-the-arm flip.
   *
   * @param {object} _skeleton The skeleton; unused.
   * @param {object} pose The pose whose system bones are aimed.
   * @implemented
   * @carbon
   */
  ModifyPose(_skeleton, pose)
  {
    if (this.trackingInfluence === 0) return;

    const tracking = this.target.GetTrackingPosition();
    if (!mat4.invert(INVERSE_WORLD_SCRATCH, this.worldTransform))
    {
      mat4.identity(INVERSE_WORLD_SCRATCH);
    }
    vec3.transformMat4(TARGET_OS_SCRATCH, tracking, INVERSE_WORLD_SCRATCH);

    const aiming = this.GetAiming();
    for (let bone = 0; bone < EveTurretAiming.SystemBones.SYSBONE_MAX; bone++)
    {
      // covers INVALID since INVALID_BONE_INDEX exceeds any bone count
      if (this._systemBoneID[bone] < pose.boneTransforms.length)
      {
        const boneTransform = pose.boneTransforms[this._systemBoneID[bone]];
        aiming.ModifySystemBoneTransform(
          bone, TARGET_OS_SCRATCH, null, this.trackingInfluence,
          boneTransform.position, boneTransform.rotation);
      }
    }
  }

  /**
   * A bone's world-of-pose transform lifted into world space - row-vector
   * boneLocal * worldTransform, gl multiply(out, worldTransform, boneWorld)
   * (Carbon cpp:757-770).
   *
   * @param {number} boneID Index of the bone.
   * @param {mat4} out Receives the bone's world transform; the turret's world transform without an animation updater.
   * @returns {mat4} The out matrix.
   * @implemented
   * @carbon
   */
  GetTurretBoneTransform(boneID, out)
  {
    mat4.copy(out, this.worldTransform);
    if (this.animationUpdater)
    {
      const boneWorld = this.animationUpdater.GetBoneTransform(boneID, mat4.create());
      if (boneWorld)
      {
        mat4.multiply(out, this.worldTransform, boneWorld);
      }
    }
    return out;
  }

  /**
   * The mesh's geometry resource, or null (Carbon cpp:772-775).
   *
   * @returns {object|null} The mesh's geometry resource, or null.
   * @implemented
   * @carbon
   */
  GetGeometryRes()
  {
    return this.mesh ? this.mesh.GetGeometryResource() : null;
  }

  /**
   * Stops running animations after the delay, queues the action animation
   * once on the base layer and the idle loop forever after it; returns the
   * action animation's duration (Carbon cpp:777-800).
   *
   * @param {string} animName The action animation, played once.
   * @param {string} animNameIdle The idle animation, looped after the action.
   * @param {number} [delay] Seconds before running animations stop.
   * @returns {number} The action animation's duration, or 0.
   * @implemented
   * @carbon
   */
  PlayAnimation(animName, animNameIdle, delay = 0)
  {
    const updater = this.animationUpdater;
    if (!updater) return 0;

    updater.StopAnimations(delay);

    let animLength = 0;
    if (animName)
    {
      if (updater.PlayAnimation(animName, false, 1, 0, 1, false))
      {
        animLength = updater.FindAnimationDurationByName(animName);
      }
    }
    if (animNameIdle)
    {
      updater.PlayAnimation(animNameIdle, false, 0, 0, 1, false);
    }
    return animLength;
  }

  /**
   * Carbon GetFireAnimationName (EveChildTurret.cpp:802-813): "Fire", or past
   * the first cycle position "Fire0" followed by the character '0' + the cycle
   * index. Carbon appends a char, so an index of 10 or more gives ':' and on,
   * not a second digit.
   *
   * @implemented
   * @returns {string} The fire animation name.
   * @carbon
   */
  _GetFireAnimationName()
  {
    let name = "Fire";
    if (this.currentCyclingFiresPos > 0)
    {
      name += "0";
      name += String.fromCharCode(48 + Math.trunc(this.currentCyclingFiresPos / this.cyclingFireGroupCount));
    }
    return name;
  }

  /**
   * The firing effect module (Carbon cpp:815-818).
   *
   * @returns {EveTurretFiringFX|null} The firing effect.
   * @implemented
   * @carbon
   */
  GetFiringEffect()
  {
    return this._firingEffect;
  }

  /**
   * Swaps the firing effect, moving its component registration and rewiring
   * its muzzle bones (Carbon cpp:820-833). Adapted: an explicit setter also
   * supersedes pending JS IO and resumes calls deferred by that IO.
   *
   * @param {EveTurretFiringFX|null} firingEffect The replacement firing effect.
   * @adapted async browser I/O: also cancels a pending load and replays the calls queued behind it.
   * @carbon
   */
  SetFiringEffect(firingEffect)
  {
    const pending = this._pendingFiringEffectCalls;
    this.CancelPendingLoad();
    const registry = this.GetComponentRegistry();
    // Carbon's BlueCastPtr<EveEntity>, a silent QueryThisInterface (cpp:823, 828).
    const previous = this._firingEffect ? BeClasses.QueryThisInterface(this._firingEffect, EveEntity, this._firingEffect.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
    if (previous) previous.UnRegister(registry);
    this._firingEffect = firingEffect;
    const entity = this._firingEffect ? BeClasses.QueryThisInterface(this._firingEffect, EveEntity, this._firingEffect.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
    if (entity) entity.Register(registry);
    this.InitializeFiringEffect();
    if (pending)
    {
      for (let i = 0; i < pending.length; i++)
      {
        const call = pending[i];
        call();
      }
    }
  }

  /**
   * Forwards a controller variable to the firing effect; the child owns no
   * controllers itself (Carbon EveChildTurret.cpp:661-667). Adapted: preserve
   * call order until the asynchronous JS resource load installs the effect.
   *
   * @param {string} name Controller variable name.
   * @param {number} value Controller variable value, passed to the firing effect; queued while it loads.
   * @adapted async browser I/O: the call is queued while the firing effect loads.
   */
  SetControllerVariable(name, value)
  {
    if (this._pendingFiringEffectCalls)
    {
      this._pendingFiringEffectCalls.push(() => this.SetControllerVariable(name, value));
      return;
    }
    if (this._firingEffect) this._firingEffect.SetControllerVariable(name, value);
  }

  /**
   * Applies resolved SOF faction values to every opaque area material of this
   * turret's mesh - the Trinity half of Carbon
   * EveSOF::SetupChildTurretMaterialFromFaction (EveSOF.cpp:4293-4320).
   *
   * The combined runtime keeps SOF independently importable, so the mesh-area walk
   * of Carbon's EveSOF method sits on the turret that owns the mesh.
   *
   * @param {Function} resolveParameter - parameter name -> vec4 or null
   * @returns {boolean} false when there is no mesh or no opaque area
   */
  ApplySofTurretMaterial(resolveParameter)
  {
    const mesh = this.GetMesh();
    if (!mesh) return false;
    const areas = mesh.GetAreas(TriBatchType.TRIBATCHTYPE_OPAQUE);
    if (!areas) return false;
    for (let i = 0; i < areas.length; i++)
    {
      const area = areas[i];
      if (!area) continue;
      const effect = area.GetMaterialInterface();
      // Carbon's ApplyFactionToTurretShader returns on a null shader.
      if (effect) EveTurretSet.applyFactionToTurretShader(effect, resolveParameter);
    }
    return true;
  }

  /**
   * Starts the firing effect's controllers (Carbon EveChildTurret.cpp:669-675).
   *
   * @adapted defer forwarding until an asynchronous JS resource load finishes.
   */
  StartControllers()
  {
    if (this._pendingFiringEffectCalls)
    {
      this._pendingFiringEffectCalls.push(() => this.StartControllers());
      return;
    }
    if (this._firingEffect) this._firingEffect.StartControllers();
  }

  /**
   * Attaches to a target object, firing the movement audio when moving off
   * idle or switching targets. Null clears the target, dropping a targeting
   * or firing turret back to idle (Carbon EveChildTurret.cpp:835-862).
   *
   * @param {object|null} target The targetable to track; null clears the target.
   * @implemented
   * @carbon
   */
  SetTargetObject(target)
  {
    if (!target)
    {
      if (this.state === EveChildTurret.State.STATE_TARGETING ||
        this.state === EveChildTurret.State.STATE_FIRING)
      {
        this.EnterStateIdle();
      }
      this.target.SetTargetable(null);
      return;
    }
    const oldTarget = this.target.GetTargetable();
    this.target.SetTargetable(target);

    if (this.playMovementSound && this.idleToTargetingMovementAudioEvent)
    {
      if (this.state === EveChildTurret.State.STATE_IDLE || oldTarget !== this.target.GetTargetable())
      {
        this._SendMovementAudioEvent(this.idleToTargetingMovementAudioEvent);
      }
    }
    this.SetTargetScale();
  }

  /**
   * The tracked targetable, or null (Carbon cpp:864-867).
   *
   * @returns {object|null} The tracked targetable, or null.
   * @implemented
   * @carbon
   */
  GetTargetObject()
  {
    return this.target.GetTargetable();
  }

  /**
   * Scales the firing effect by the target's radius (Carbon cpp:869-876).
   *
   * @implemented
   * @carbon
   */
  SetTargetScale()
  {
    if (this._firingEffect)
    {
      this._firingEffect.SetScaleByRadius(this.target.GetRadius());
    }
  }

  /**
   * Sends a movement audio event through the observer's emitter (the EveTurretSet seam).
   *
   * @param {string} eventName The audio event to send.
   */
  _SendMovementAudioEvent(eventName)
  {
    SendEventToAudEmitter(this.turretMovementObserver, eventName);
  }

  // The state enum matches EveTurretSet's values (Carbon EveChildTurret.h:
  // 61-69); one identity, owned by the set that had it first.
  /** @carbon */
  static State = EveTurretSet.State;

  /** ImpactBehaviour::Type (EveTurretTarget.h:13-22), shared with EveTurretTarget. */
  static ImpactBehaviour = EveTurretTarget.ImpactBehaviour;

  static INVALID_BONE_INDEX = INVALID_BONE_INDEX;

  static MUZZLECOUNT_MAX = EveTurretFiringFX.MUZZLE_COUNT_MAX;


  /**
   * Carbon: EveChildTurret::GetDebugOptions (EveChildTurret.cpp:99-111): the mesh's options, then the firing effect's
   * and the movement observer's.
   *
   * @implemented
   * @param {Tr2DebugRendererOptions} options Debug options to fill.
   * @carbon
   */
  GetDebugOptions(options)
  {
    super.GetDebugOptions(options);
    if (this._firingEffect !== null) this._firingEffect.GetDebugOptions(options);
    if (this.turretMovementObserver !== null) this.turretMovementObserver.GetDebugOptions(options);
  }

  /**
   * Carbon: EveChildTurret::RenderDebugInfo (EveChildTurret.cpp:113-126): the mesh's, then the firing effect's, then
   * the movement observer's while it plays its sound.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer Debug renderer to draw into.
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    super.RenderDebugInfo(renderer);
    if (this._firingEffect !== null) this._firingEffect.RenderDebugInfo(renderer);
    if (this.turretMovementObserver !== null && this.playMovementSound) this.turretMovementObserver.RenderDebugInfo(renderer);
  }
}

// EveChildTurret_Blue.cpp: native exposure.
