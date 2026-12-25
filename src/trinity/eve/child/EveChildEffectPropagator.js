import { BeClasses } from "#exposure/registry";
import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildEffectPropagator.h
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildEffectPropagator.cpp
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildEffectPropagator_Blue.cpp
import { meta, type } from "#schema";
import { EveSpaceObject2 } from "../spaceObject/EveSpaceObject2.js";
import { EveChildContainer } from "./EveChildContainer.js";
import { EveEntity } from "../EveEntity.js";
import { EveSpaceObjectChild } from "./EveSpaceObjectChild.js";
import { IEveSpaceObjectChild } from "./IEveSpaceObjectChild.js";
import { INotify } from "#exposure/interfaces/INotify";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { Tr2Lod } from "../EveLODHelper.js";
import { PropagationType, TriggerType } from "../../generated/eve/child/enums.js";
import { IsMatch, blue } from "#blue";

// Module scratch for the trigger-driven locator paths (allocation rules:
// copy-into, never allocate per frame; child updates run sequentially so the
// scratch is non-reentrant by construction).
const BOUNDS_SCRATCH = vec4.create();
const SPHERE_CENTER_SCRATCH = vec3.create();

// Carbon TriQuaternionDirVector (TriMath.cpp:262-269): stores the NORMALIZED
// direction vector in the quaternion x/y/z slots with w = 0. It is a packed
// direction, not a rotation - no quaternion composition happens here.
function TriQuaternionDirVector(out, v)
{
  const length = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
  const scale = length ? 1 / length : 0;
  out[0] = v[0] * scale;
  out[1] = v[1] * scale;
  out[2] = v[2] * scale;
  out[3] = 0;
  return out;
}

// Carbon EveChildEffectPropagator::Transform (h:66-72): the per-locator
// processed record. Records are allocated on trigger (ProcessLocators), never
// per frame.
function NewTransformRecord()
{
  return {
    rotation: quat.create(),
    position: vec3.create(),
    scale: vec3.fromValues(1, 1, 1),
    sqrDistToSphereCenter: 0,
    // Ours (CE-171): the locator bone, so the instance follows it; -1 for none.
    boneIndex: -1
  };
}

// Carbon SortByCircleDist (h:74-80): ascending squared distance to the
// trigger-sphere center.
function SortByCircleDist(lhs, rhs)
{
  return lhs.sqrDistToSphereCenter - rhs.sqrDistToSphereCenter;
}


/** EveChildEffectPropagator (eve/child) - generated from schema shapeHash 0f2a96e8.... */
@be.define({
  name: "EveChildEffectPropagator",
  // EveChildEffectPropagator.h:19-20: the C++ base list, in Carbon's order.
  inherit: [ EveChildContainer ],
  // EveChildEffectPropagator_Blue.cpp:27-78, in Carbon's order.
  interfaces: [ EveChildContainer, EveSpaceObjectChild, IEveSpaceObjectChild, INotify, EveEntity ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "effect", be.PERSISTONLY | be.NOTIFY, "_effect" ],
    [ be.PROP, "effect" ],
    [ be.ATTR, "triggerSphereRadiusCurve", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "localLocators", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "curveSets", be.READ | be.PERSIST ],
    [ be.ATTR_CHOOSER, "propagationType", be.READWRITE | be.PERSIST | be.ENUM | be.NOTIFY, "trinity.EveChildEffectPropagator.PropagationType" ],
    [ be.ATTR_CHOOSER, "triggerMethood", be.READWRITE | be.PERSIST | be.ENUM | be.NOTIFY, "trinity.EveChildEffectPropagator.TriggerType" ],
    [ be.ATTR, "trigger", be.READWRITE ],
    [ be.ATTR, "isPlaying", be.READ ],
    [ be.ATTR, "playTime", be.READ ],
    [ be.ATTR, "triggerSphereScalarMulti", be.READ ],
    [ be.ATTR, "completeness", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "triggerSphereOffset", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "effectScaling", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "randScaleMin", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "randScaleMax", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "stopToClearDelay", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "skipCleanup", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "replayAfterDelay", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "numTriggers", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "range", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "minRangeThreshold", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "ClosenessPreference", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "locatorSetName", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "frequency", be.READWRITE | be.PERSIST | be.NOTIFY | be.NOTIFY ],
    [ be.ATTR, "durationPerEffect", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "stopAfterNumTriggers", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.METHOD, "RebuildLocalTransform", be.WRAP ],
    [ be.METHOD, "Stop", be.WRAP ],
    [ be.PROP_RO, "partTag" ],
    [ be.METHOD, "GetParent", be.WRAP ],
    [ be.METHOD, "GetOwner", be.WRAP ]
  ]
})
export class EveChildEffectPropagator extends EveChildContainer
{
  /**
   * Detaches the propagated effect's parent and owner pointers.
   * Carbon: ~EveChildEffectPropagator (trinity/trinity/Eve/SpaceObject/Children/EveChildEffectPropagator.cpp:40-43).
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    this.UnregisterChild(this._effect);
  }


  /**
   * m_type (PropagationType - enum PropagationType) [READWRITE, PERSIST, ENUM, NOTIFY]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObject/Children/EveChildEffectPropagator_Blue.cpp:44); chooser PropagationChooser (trinity/trinity/Eve/SpaceObject/Children/EveChildEffectPropagator_Blue.cpp:7).
   */
  @type.int32
  @type.enum("trinity.EveChildEffectPropagator.PropagationType")
  propagationType = 0;

  /**
   * m_triggerMethod (TriggerType - enum TriggerType) [READWRITE, PERSIST, ENUM, NOTIFY]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObject/Children/EveChildEffectPropagator_Blue.cpp:45); chooser PropagationTriggerChooser (trinity/trinity/Eve/SpaceObject/Children/EveChildEffectPropagator_Blue.cpp:15).
   */
  @type.int32
  @type.enum("trinity.EveChildEffectPropagator.TriggerType")
  triggerMethood = 0;

  /** m_stopAfterNumTriggers (float) [READWRITE, PERSIST, NOTIFY] */


  @type.float32
  @meta.ui({
    group: "intervalTriggers"
  })
  stopAfterNumTriggers = -1;

  /** m_randScaleMin (float) [READWRITE, PERSIST, NOTIFY] */


  @type.float32
  @meta.ui({
    group: "SpawnSettings"
  })
  randScaleMin = 1;

  /** m_randScaleMax (float) [READWRITE, PERSIST, NOTIFY] */


  @type.float32
  @meta.ui({
    group: "SpawnSettings"
  })
  randScaleMax = 1;

  /** m_triggerSphereOffset (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  @meta.ui({
    group: "SpawnSettings"
  })
  triggerSphereOffset = vec3.create();

  /**
   * m_effect (EveChildInstanceContainerPtr, private, h:100), persisted under
   * its exposed name by MAP_ATTRIBUTE "effect" PERSISTONLY | NOTIFY
   * (EveChildEffectPropagator_Blue.cpp:37). Readers write it directly,
   * bypassing the setter, and OnModified then locks its edit mode.
   * Carbon: EveChildEffectPropagator::m_effect (trinity/trinity/Eve/SpaceObject/Children/EveChildEffectPropagator.h:100); MAP_ATTRIBUTE (trinity/trinity/Eve/SpaceObject/Children/EveChildEffectPropagator_Blue.cpp:37).
   */


  /** Carbon: m_effect (trinity/trinity/Eve/SpaceObject/Children/EveChildEffectPropagator.h:100).
   */
  @type.object.ref("EveChildInstanceContainer")
  _effect = null;

  /**
   * Carbon MAP_PROPERTY "effect" over GetEffect/SetEffect
   * (EveChildEffectPropagator_Blue.cpp:38): the setter moves component and
   * child registration to the replacement container.
   *
   * @returns {object|null} The propagated EveChildInstanceContainer, from GetEffect.
   * @implemented
   */
  @type.rootRef("EveChildInstanceContainer")
  get effect()
  {
    return this.GetEffect();
  }

  /**
   * Re-registers the propagated effect container with the child hierarchy.
   *
   * @param {object|null} value The replacement EveChildInstanceContainer, passed to SetEffect.
   * @implemented
   */
  set effect(value)
  {
    this.SetEffect(value);
  }

  /** m_stopToClearDelay (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Looping (TriggerSphereCurve)"
  })
  stopToClearDelay = 0;

  /** m_rndClosenessPreference (float) [READWRITE, PERSIST, NOTIFY] */


  @type.float32
  @meta.ui({
    group: "RandomLocators"
  })
  ClosenessPreference = 0.25;

  /** m_effectScaling (Vector3) [READWRITE, PERSIST, NOTIFY] */


  @type.vec3
  @meta.ui({
    group: "SpawnSettings"
  })
  effectScaling = vec3.fromValues(1, 1, 1);

  /** m_effectDuration (float) [READWRITE, PERSIST, NOTIFY] */


  @type.float32
  @meta.ui({
    group: "intervalTriggers"
  })
  durationPerEffect = 3;

  /** m_isPlaying (bool) [READ] */
  @type.boolean
  isPlaying = false;

  /** m_localLocators (EveLocatorSetsPtr) [READWRITE, PERSIST] */
  @type.object.ref("EveLocatorSets")
  localLocators = null;

  /** m_triggerSphereRadiusCurve (Tr2CurveScalarPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2CurveScalar")
  triggerSphereRadiusCurve = null;

  /** m_triggerSphereScalarMulti (float) [READ] */
  @type.float32
  triggerSphereScalarMulti = 1;

  /** m_locatorSetName (BlueSharedString) [READWRITE, PERSIST, NOTIFY] */


  @type.sharedString
  @meta.ui({
    group: "ExternalLocatorSet"
  })
  locatorSetName = "";

  /** m_completeness (float) [READWRITE, PERSIST, NOTIFY] */


  @type.float32
  @meta.ui({
    group: "SpawnSettings"
  })
  completeness = 1;

  /** m_replayAfterDelay (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Looping (TriggerSphereCurve)"
  })
  replayAfterDelay = false;

  /** m_trigger (bool) [READWRITE] */
  @type.boolean
  trigger = false;

  /** m_rndMinRangeThreshold (float) [READWRITE, PERSIST, NOTIFY] */


  @type.float32
  @meta.ui({
    group: "RandomLocators"
  })
  minRangeThreshold = 0;

  /** m_playTime (float) [READ] */
  @type.float32
  playTime = 0;

  /** m_rndRange (float) [READWRITE, PERSIST, NOTIFY] */


  @type.float32
  @meta.ui({
    group: "RandomLocators"
  })
  range = 500;

  /** m_numTriggers (int64_t) [READWRITE, PERSIST, NOTIFY] */


  @type.int64
  @meta.ui({
    group: "RandomLocators"
  })
  numTriggers = 10;

  /** m_frequency (float) [READWRITE, PERSIST, NOTIFY] */


  @type.float32
  @meta.ui({
    group: "intervalTriggers"
  })
  frequency = 1;

  /** m_skipCleanup (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Looping (TriggerSphereCurve)"
  })
  skipCleanup = false;

  /** @carbon */
  _currentTriggerIndex = 0;

  /** @carbon */
  _numDeleted = 0;

  // Carbon m_processedTransforms/m_lastTriggered/m_delayTimer: runtime-only
  // trigger state (never persisted; Carbon keeps them off the Blue surface).
  /** @carbon */
  _processedTransforms = [];

  /** @carbon */
  _lastTriggered = [];

  /** @carbon */
  _delayTimer = 0;

  /**
   * Carbon EveChildEffectPropagator::Play (cpp:102-114): reset via Stop, then
   * arm playback; without an effect the propagator never starts.
   *
   * @implemented
   * @carbon
   */
  Play()
  {
    this.Stop();

    if (!this._effect)
    {
      return;
    }

    this.trigger = false;
    this.isPlaying = true;
    this._delayTimer = this.stopToClearDelay;
  }

  /**
   * Carbon EveChildEffectPropagator::Stop (cpp:120-130).
   *
   * @implemented
   */
  @meta.ui({
    icon: "timeline/stop.png",
    favorite: true
  })
  Stop()
  {
    this.isPlaying = false;
    this.playTime = 0;
    this._currentTriggerIndex = 0;
    this._numDeleted = 0;

    if (this._effect)
    {
      this._effect.ClearInstanceList();
    }
  }

  /**
   * Carbon EveChildEffectPropagator::Initialize (cpp:132-140).
   *
   * @returns {boolean} The result of the base container's Initialize.
   * @implemented
   * @carbon
   */
  Initialize()
  {
    if (this._effect) this._effect.DisableEditMode(true);
    return super.Initialize();
  }

  /**
   * Carbon EveChildEffectPropagator::OnModified (cpp:62-96): edit-mode lock
   * on effect changes, clamps for completeness/randScaleMin/randScaleMax, and
   * the playTime re-anchor on frequency changes. The value argument follows
   * the repo's OnModified duck (field name or field value).
   *
   * @param {*} [value] The changed member, matched with IsMatch against the members that need handling.
   * @returns {boolean} The result of the base container's _OnNotifyMember.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(value = null)
  {
    if (IsMatch(value, "_effect"))
    {
      if (this._effect) this._effect.DisableEditMode(true);
    }

    if (IsMatch(value, "completeness"))
    {
      this.completeness = Math.min(1, Math.max(0, this.completeness));
    }

    if (IsMatch(value, "randScaleMin"))
    {
      this.randScaleMin = Math.min(this.randScaleMax, Math.max(0, this.randScaleMin));
    }

    if (IsMatch(value, "randScaleMax"))
    {
      this.randScaleMax = Math.max(this.randScaleMax, this.randScaleMin);
    }

    if (IsMatch(value, "frequency"))
    {
      if (this.frequency !== 0)
      {
        this.playTime = this._currentTriggerIndex / this.frequency;
      }
    }

    return super._OnNotifyMember(value);
  }

  /**
   * Carbon EveChildEffectPropagator::ManageTriggers (cpp:142-169): fire an
   * instance for every processed locator the growing trigger sphere has
   * swallowed; the list is distance-sorted so the scan stops at the first
   * locator still outside.
   *
   * @implemented
   * @carbon
   */
  ManageTriggers()
  {
    if (!this.triggerSphereRadiusCurve)
    {
      return;
    }

    if (!this._effect)
    {
      return;
    }

    let currentRadSqr = Number(this.triggerSphereRadiusCurve.GetValueAt(this.playTime) ?? 0) * this.triggerSphereScalarMulti;
    currentRadSqr = currentRadSqr * currentRadSqr;

    const records = this._processedTransforms;
    for (let index = this._currentTriggerIndex; index < records.length; index++)
    {
      const record = records[index];
      if (record.sqrDistToSphereCenter < currentRadSqr)
      {
        this._effect.CreateInstance(record.scale, record.rotation, record.position, record.boneIndex);
        this._currentTriggerIndex++;
      }
      else
      {
        break;
      }
    }
  }

  /**
   * Sync-side frame update (Carbon EveChildEffectPropagator::UpdateSyncronous,
   * cpp:175-233): consume a pending trigger (process + sort the locators and
   * restart playback, seeding the interval-trigger history), forward the sync
   * tick to the effect container, then advance the active trigger method.
   * Carbon deliberately does NOT call the EveChildContainer base here - the
   * effect container replaces the child fan-out.
   *
   * @implemented
   * @param {Object} updateContext - frame context (EveUpdateContext)
   * @param {EveChildUpdateParams} params
   * @carbon
   */
  UpdateSyncronous(updateContext, params)
  {
    if (this.trigger)
    {
      this.ProcessLocators(params.spaceObjectParent);
      this.Play();

      if (this.triggerMethood === EveChildEffectPropagator.TriggerType.INTERVAL_TRIGGERS)
      {
        // Carbon (cpp:182-191): the last-triggered ring holds
        // floor(effectDuration * frequency) slots primed with -1.
        const size = Math.max(Math.floor(this.durationPerEffect * this.frequency), 0);
        this._lastTriggered.length = 0;
        for (let index = 0; index < size; index++)
        {
          this._lastTriggered.push(-1);
        }
      }
    }

    if (this._effect) this._effect.UpdateSyncronous(updateContext, params);

    if (!this.isPlaying)
    {
      return;
    }

    switch (this.triggerMethood)
    {
      case EveChildEffectPropagator.TriggerType.TRIGGER_SPHERE_CURVE:
        this.UpdateTriggerCurve(updateContext);
        break;
      case EveChildEffectPropagator.TriggerType.INTERVAL_TRIGGERS:
        if (this.frequency !== 0)
        {
          this.UpdateTriggerInterval(updateContext);
        }
        else
        {
          this.Stop();
        }
        break;
      case EveChildEffectPropagator.TriggerType.INSTANT_PERMANENT:
        this.playTime += updateContext.GetDeltaT();
        if (this._currentTriggerIndex === 0)
        {
          const processedTransforms = this._processedTransforms;
          for (let i = 0; i < processedTransforms.length; i++)
          {
            const record = processedTransforms[i];
            this._effect.CreateInstance(record.scale, record.rotation, record.position, record.boneIndex);
          }
          this._currentTriggerIndex++;
        }
        break;
      default:
        break;
    }
  }

  /**
   * Carbon EveChildEffectPropagator::UpdateTriggerCurve (cpp:235-275):
   * advance playTime, let the trigger sphere fire instances, then handle the
   * end of the curve (skip cleanup, delayed replay with re-randomized locator
   * sizes, or stop).
   *
   * @param {object} updateContext Scene-wide EveUpdateContext; supplies the frame delta time.
   * @implemented
   * @carbon
   */
  UpdateTriggerCurve(updateContext)
  {
    const dt = updateContext.GetDeltaT();
    this.playTime += dt;

    if (this._effect)
    {
      this.ManageTriggers();
    }

    if (!this.triggerSphereRadiusCurve)
    {
      this.Stop();
      return;
    }

    if (this.playTime > this.triggerSphereRadiusCurve.Length())
    {
      if (this.skipCleanup)
      {
        return;
      }

      if (this.replayAfterDelay)
      {
        if (this._delayTimer > 0)
        {
          this._delayTimer -= dt;
        }
        else
        {
          this.RecalculateLocatorSizes();
          this.Play();
        }
      }
      else
      {
        this.Stop();
      }
    }
  }

  /**
   * Carbon EveChildEffectPropagator::UpdateTriggerInterval (cpp:277-319):
   * frequency-paced spawning from smart-random locators with a spawn cap,
   * plus paced deletion of expired instances (PopFront) until the loop
   * drains.
   *
   * @param {object} updateContext Scene-wide EveUpdateContext; supplies the frame delta time.
   * @implemented
   * @carbon
   */
  UpdateTriggerInterval(updateContext)
  {
    const dt = updateContext.GetDeltaT();
    this.playTime += dt;

    if (this._processedTransforms.length === 0)
    {
      return;
    }

    if (this.stopAfterNumTriggers > 0 && this.durationPerEffect !== -1 &&
      this.playTime > (this.stopAfterNumTriggers / this.frequency + this.durationPerEffect))
    {
      this.Stop();
      return;
    }

    // Triggers based on the frequency interval unless the maximum amount of
    // spawns has been reached (cpp:293-306).
    if (this.playTime > this._currentTriggerIndex / this.frequency &&
      (this._currentTriggerIndex < this.stopAfterNumTriggers || this.stopAfterNumTriggers < 0))
    {
      const locatorIndex = this.GetSmartRandomLocatorIndex();
      if (this._lastTriggered.length)
      {
        this._lastTriggered.shift();
      }
      this._lastTriggered.push(locatorIndex);

      const record = this._processedTransforms[locatorIndex];
      this._effect.CreateInstance(record.scale, record.rotation, record.position, record.boneIndex);
      this._currentTriggerIndex++;
    }

    if (this.durationPerEffect !== -1 &&
      this.playTime > (this._numDeleted / this.frequency) + this.durationPerEffect)
    {
      this._effect.PopFront();
      this._numDeleted++;

      if (this._numDeleted === this._currentTriggerIndex)
      {
        // Prevent debug rendering on a running loop after it finishes (see
        // InstanceContainers) - cpp:315.
        this._currentTriggerIndex = 0;
        this._lastTriggered.length = 0;
      }
    }
  }

  /**
   * Carbon EveChildEffectPropagator::GetSmartRandomLocatorIndex
   * (cpp:321-353): rejection-sample a locator index not in the recent-trigger
   * history, with Carbon's early exit when the history covers the set or the
   * spawn rate saturates 75% of the locators.
   *
   * Random draws delegate to the matching generator in global/math/random.js.
   *
   * @returns {number} An index into the processed locators.
   * @implemented
   * @carbon
   */
  GetSmartRandomLocatorIndex()
  {
    let locatorIndex = -1;
    const ptSize = this._processedTransforms.length;
    const ltSize = this._lastTriggered.length;

    if (ltSize >= ptSize || this.frequency * this.durationPerEffect > 0.75 * ptSize)
    {
      locatorIndex = carbonRandom.triRandInt(ptSize);
    }
    else
    {
      // Carbon (cpp:333-338): this loop should rarely repeat; the early exit
      // above bounds the bad case (small locator set, long duration, frequent
      // triggers).
      while (locatorIndex === -1)
      {
        locatorIndex = carbonRandom.triRandInt(ptSize);
        for (let index = 0; index < ltSize; index++)
        {
          if (locatorIndex === this._lastTriggered[index])
          {
            locatorIndex = -1;
            break;
          }
        }
      }
    }
    return locatorIndex;
  }

  /**
   * Per-frame async update (Carbon EveChildEffectPropagator::UpdateAsyncronous,
   * cpp:355-368): gate on IsRendering, tick the effect container, then run the
   * EveChildContainer base (which rebuilds the world transform - the Carbon
   * row-vector local * parent composition lives in
   * EveChildTransform.UpdateTransform as mat4.multiply(world, parent, local)).
   *
   * @implemented
   * @param {Object} updateContext - frame context (EveUpdateContext)
   * @param {EveChildUpdateParams} params
   * @returns {Float32Array} worldTransform
   * @carbon
   */
  UpdateAsyncronous(updateContext, params)
  {
    if (!this.IsRendering())
    {
      return this.worldTransform;
    }

    if (this._effect) this._effect.UpdateAsyncronous(updateContext, params);

    return super.UpdateAsyncronous(updateContext, params);
  }

  /**
   * Carbon EveChildEffectPropagator::UpdateVisibility (cpp:391-397): the
   * effect container alone receives the visibility tick (no base fan-out).
   *
   * @param {object} updateContext Scene-wide EveUpdateContext, passed to the effect container.
   * @param {mat4|null} [parentTransform] Parent-to-world transform, passed to the effect container.
   * @param {number} [parentLod] LOD of the owner space object, passed to the effect container.
   * @implemented
   * @carbon
   */
  UpdateVisibility(updateContext, parentTransform = null, parentLod = Tr2Lod.TR2_LOD_HIGH)
  {
    if (this._effect) this._effect.UpdateVisibility(updateContext, parentTransform, parentLod);
  }

  /**
   * Carbon EveChildEffectPropagator::GetRenderables (cpp:399-410): nothing
   * renders until the first trigger fired; then the effect container
   * contributes its instances.
   *
   * @param {Array} out Receives the effect container's renderables once the first trigger has fired.
   * @returns {Array} The same out array.
   * @implemented
   * @carbon
   */
  GetRenderables(out)
  {
    if (this._currentTriggerIndex === 0)
    {
      return out;
    }

    if (this._effect) this._effect.GetRenderables(out);
    return out;
  }

  /**
   * Carbon EveChildEffectPropagator::AddQuadsToQuadRenderer (cpp:370-381):
   * only the propagated effect adds quads, not the container's objects.
   *
   * @param {object} frustum The TriFrustum, passed to the effect container.
   * @param {object} quadRenderer The Tr2QuadRenderer, passed to the effect container.
   * @implemented
   * @carbon
   */
  AddQuadsToQuadRenderer(frustum, quadRenderer)
  {
    if (!this.IsRendering())
    {
      return;
    }
    if (this._effect) this._effect.AddQuadsToQuadRenderer(frustum, quadRenderer);
  }

  /**
   * Carbon EveChildEffectPropagator::RegisterWithQuadRenderer (cpp:383-389).
   *
   * @param {object} quadRenderer The Tr2QuadRenderer, passed to the effect container.
   * @implemented
   * @carbon
   */
  RegisterWithQuadRenderer(quadRenderer)
  {
    if (this._effect) this._effect.RegisterWithQuadRenderer(quadRenderer);
  }

  /**
   * Carbon EveChildEffectPropagator::ProcessLocalLocators (cpp:412-440):
   * sample the owned locator set through the completeness gate; the trigger
   * sphere scalar becomes twice the farthest locator distance.
   *
   * Random draws delegate to the matching generator in global/math/random.js.
   *
   * @implemented
   * @carbon
   */
  ProcessLocalLocators()
  {
    if (!this.localLocators)
    {
      return;
    }

    const locators = this.localLocators.GetLocators();

    this.triggerSphereScalarMulti = 0;
    for (let i = 0; i < locators.length; i++)
    {
      const locator = locators[i];
      if (carbonRandom.triRand() > this.completeness)
      {
        continue;
      }

      const record = NewTransformRecord();
      vec3.copy(record.position, locator.position);
      const lengthSq = vec3.squaredLength(record.position);
      this.triggerSphereScalarMulti = Math.max(this.triggerSphereScalarMulti, lengthSq);
      // Locator directions persist as packed quaternions; copied verbatim
      // (Carbon t.rotation = it->direction - no composition).
      quat.copy(record.rotation, locator.direction);
      const rand = this.randScaleMin + carbonRandom.triRand() * (this.randScaleMax - this.randScaleMin);
      // Carbon t.scale = m_effectScaling * rand - scalar-vector scale.
      vec3.scale(record.scale, this.effectScaling, rand);
      this._processedTransforms.push(record);
    }

    this.triggerSphereScalarMulti = Math.sqrt(this.triggerSphereScalarMulti) * 2;
  }

  /**
   * Carbon EveChildEffectPropagator::ProcessRefLocators (cpp:442-480): pull
   * the named locator set (default "damage") from the space-object parent and
   * scale the trigger sphere by the parent's bounding-sphere radius.
   *
   * Random draws delegate to the matching generator in global/math/random.js.
   * Carbon drops the locator's bone, so a propagated effect stays where the locator was authored
   * while the hull animates (CE-171); ours keeps it, and CreateInstance attaches
   * the instance to that bone, as the instance container's own locator path
   * does (EveChildInstanceContainer.cpp:211, :265-273).
   *
   * @param {object|null} parent The parent; when it is an EveSpaceObject2 its locator set and bounding sphere are read.
   * @adapted Fixes CE-171: Carbon drops the locator's bone; ours keeps its index on the record.
   * @carbon
   */
  ProcessRefLocators(parent)
  {
    if (this.locatorSetName === "")
    {
      this.locatorSetName = "damage";
    }

    let locators = null;

    const spaceObject = BeClasses.DynamicCast(parent, EveSpaceObject2);
    if (spaceObject)
    {
      locators = spaceObject.GetLocatorsForSet(this.locatorSetName);
      vec4.set(BOUNDS_SCRATCH, 0, 0, 0, 0);
      spaceObject.GetBoundingSphere(BOUNDS_SCRATCH);
      this.triggerSphereScalarMulti = BOUNDS_SCRATCH[3];
    }
    else
    {
      return;
    }

    if (locators)
    {
      for (let i = 0; i < locators.length; i++)
      {
        const locator = locators[i];
        if (carbonRandom.triRand() > this.completeness)
        {
          continue;
        }

        const record = NewTransformRecord();
        vec3.copy(record.position, locator.position);
        quat.copy(record.rotation, locator.direction);
        record.boneIndex = locator.boneIndex;
        const rand = this.randScaleMin + carbonRandom.triRand() * (this.randScaleMax - this.randScaleMin);
        // Carbon t.scale = m_effectScaling * rand - scalar-vector scale.
        vec3.scale(record.scale, this.effectScaling, rand);
        this._processedTransforms.push(record);
      }
    }
  }

  /**
   * Carbon EveChildEffectPropagator::ProcessRandomSpreadLocators
   * (cpp:482-508): uniform points on the unit sphere pushed out by a
   * closeness-biased distance inside [minRangeThreshold, range]; the packed
   * direction quaternion comes from TriQuaternionDirVector.
   *
   * Random draws delegate to the matching generator in global/math/random.js.
   *
   * @implemented
   * @carbon
   */
  ProcessRandomSpreadLocators()
  {
    for (let index = 0; index < this.numTriggers; index++)
    {
      if (carbonRandom.triRand() > this.completeness)
      {
        continue;
      }

      // Carbon (cpp:491-493): dist starts uniform, is pulled toward the
      // closeness preference by a second uniform draw, then maps into
      // [minRangeThreshold, range].
      let dist = carbonRandom.triRand();
      dist += (this.ClosenessPreference - dist) * carbonRandom.triRand();
      dist = this.minRangeThreshold + (this.range - this.minRangeThreshold) * dist;

      // Carbon (cpp:495-497): uniform unit-sphere direction from (a, z).
      const a = 2 * Math.PI * carbonRandom.triRand();
      const z = carbonRandom.triRand() * 2 - 1;
      const s = Math.sqrt(1 - z * z);

      const record = NewTransformRecord();
      // Carbon t.position = angle * dist - scalar-vector scale.
      vec3.set(record.position, s * Math.cos(a) * dist, s * Math.sin(a) * dist, z * dist);
      // TriQuaternionDirVector(&t.rotation, &angle) - packed direction, no
      // quaternion composition.
      vec3.set(SPHERE_CENTER_SCRATCH, s * Math.cos(a), s * Math.sin(a), z);
      TriQuaternionDirVector(record.rotation, SPHERE_CENTER_SCRATCH);
      const rand = this.randScaleMin + carbonRandom.triRand() * (this.randScaleMax - this.randScaleMin);
      // Carbon t.scale = m_effectScaling * rand - scalar-vector scale.
      vec3.scale(record.scale, this.effectScaling, rand);
      this._processedTransforms.push(record);
    }
    this.triggerSphereScalarMulti = this.range;
  }

  /**
   * Carbon EveChildEffectPropagator::ProcessLocators (cpp:515-542): rebuild
   * the processed-locator list for the selected propagation type, stop when
   * nothing survived the completeness gate, then distance-sort.
   *
   * @param {object|null} [parent] The parent, used by the locator-set-by-reference propagation type.
   * @implemented
   * @carbon
   */
  ProcessLocators(parent = null)
  {
    this._processedTransforms.length = 0;

    switch (this.propagationType)
    {
      case EveChildEffectPropagator.PropagationType.LOCAL_LOCATORS:
        this.ProcessLocalLocators();
        break;
      case EveChildEffectPropagator.PropagationType.LOCATOR_SET_BY_REF:
        this.ProcessRefLocators(parent);
        break;
      case EveChildEffectPropagator.PropagationType.RANDOM_SPREAD:
        this.ProcessRandomSpreadLocators();
        break;
      default:
        break;
    }

    if (this._processedTransforms.length === 0)
    {
      this.Stop();
      return;
    }

    this.DistanceSortLocators();
  }

  /**
   * Carbon EveChildEffectPropagator::RecalculateLocatorSizes (cpp:544-551):
   * re-randomize the per-locator scale for a delayed replay.
   *
   * Random draws delegate to the matching generator in global/math/random.js.
   *
   * @implemented
   * @carbon
   */
  RecalculateLocatorSizes()
  {
    const processedTransforms = this._processedTransforms;
    for (let i = 0; i < processedTransforms.length; i++)
    {
      const record = processedTransforms[i];
      const rand = this.randScaleMin + carbonRandom.triRand() * (this.randScaleMax - this.randScaleMin);
      // Carbon it->scale = m_effectScaling * rand - scalar-vector scale.
      vec3.scale(record.scale, this.effectScaling, rand);
    }
  }

  /**
   * Carbon EveChildEffectPropagator::DistanceSortLocators (cpp:558-566):
   * squared distance of every locator to the scaled trigger-sphere center,
   * then an ascending sort so ManageTriggers can early-out.
   *
   * @implemented
   * @carbon
   */
  DistanceSortLocators()
  {
    // Carbon: it->position - m_triggerSphereOffset * m_triggerSphereScalarMulti
    // - scalar-vector scale plus a vector difference, no matrix composition.
    vec3.scale(SPHERE_CENTER_SCRATCH, this.triggerSphereOffset, this.triggerSphereScalarMulti);
    const processedTransforms = this._processedTransforms;
    for (let i = 0; i < processedTransforms.length; i++)
    {
      const record = processedTransforms[i];
      record.sqrDistToSphereCenter = vec3.squaredDistance(record.position, SPHERE_CENTER_SCRATCH);
    }

    this._processedTransforms.sort(SortByCircleDist);
  }

  /**
   * Carbon EveChildEffectPropagator::GetEffect (cpp:642-645).
   *
   * @returns {object|null} The propagated EveChildInstanceContainer.
   * @implemented
   * @carbon
   */
  GetEffect()
  {
    return this._effect;
  }

  /**
   * Carbon EveChildEffectPropagator::SetEffect (cpp:647-658): unregisters
   * the current effect from both the component registry and child hierarchy,
   * installs the replacement, then registers it with both owners.
   *
   * @param {object|null} effect The replacement EveChildInstanceContainer; undefined stores null.
   * @implemented
   * @carbon
   */
  SetEffect(effect)
  {
    this.UnRegisterComponents();
    this.UnregisterChild(this._effect);
    this._effect = effect ?? null;
    this.RegisterChild(this._effect);
    this.RegisterComponents();
  }

  /**
   * Carbon EveChildEffectPropagator::SetControllerVariable (cpp:660-666):
   * the effect container alone receives the variable (no base fan-out).
   *
   * @param {string} name Controller variable name, passed to the effect container.
   * @param {number} value Controller variable value, passed to the effect container.
   * @implemented
   * @carbon
   */
  SetControllerVariable(name, value)
  {
    if (this._effect) this._effect.SetControllerVariable(String(name ?? ""), Number(value));
  }

  /**
   * Carbon EveChildEffectPropagator::RegisterComponents (cpp:46-52).
   *
   * @implemented
   * @carbon
   */
  RegisterComponents()
  {
    if (this.IsInRegistry() && this._effect)
    {
      this._effect.Register(this.GetComponentRegistry());
    }
  }

  /**
   * Carbon EveChildEffectPropagator::UnRegisterComponents (cpp:54-60).
   *
   * @implemented
   * @carbon
   */
  UnRegisterComponents()
  {
    if (this.IsInRegistry() && this._effect)
    {
      this._effect.UnRegister(this.GetComponentRegistry());
    }
  }

  /** @carbon */
  static PropagationType = PropagationType;

  /** @carbon */
  static TriggerType = TriggerType;

}


// EveChildEffectPropagator_Blue.cpp ends this concrete interface table without chaining its base.
