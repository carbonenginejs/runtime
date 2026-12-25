
import { exposure as be } from "#be";
// Source: trinity/trinity/Eve/SpaceObject/Children/SmartLightSets/attributeModifiers/EveSmartLightBaseAttributeModifier.h
import { IsMatch } from "#blue";
import { IInitialize } from "#exposure/interfaces/IInitialize";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { meta, type } from "#schema";
import { INotify } from "#blue";
import { LifeTimeFormulas } from "./enums.js";

/** Owns common smart-light activation state and a nominal modifier contract whose optional colour and controller hooks default to no-ops while required update and attribute-processing methods throw until a concrete modifier implements them. */
@be.define({
  name: "EveSmartLightBaseAttributeModifier",
  // EveSmartLightBaseAttributeModifier.h:13-15: the C++ base list, in Carbon's order.
  inherit: [ IInitialize, INotify ],
  // EveSmartLightBaseAttributeModifier_Blue.cpp:21-42, in Carbon's order.
  interfaces: [ IInitialize, INotify ],
  members: [
    [ be.ATTR, "attributeMultiplier", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "active", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "activationOverLifetime", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "lifeTimeFormula", be.READWRITE | be.PERSIST | be.ENUM, "trinity.LifetimeFormula" ],
    [ be.ATTR, "perInstanceOffset", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "restartPlayTimeWhenInactive", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "playTime", be.READ ],
    [ be.ATTR, "startsActive", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "delayedActivation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "crossFadeDuration", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "crossFadeIntensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "activationValue", be.READ ],
    [ be.ATTR, "finalAttributeMultiplier", be.READ ],
    // Content compatibility extension, absent from public Carbon; see the no-op field below.
    [ be.ATTR, "crossFadeCurve", be.READWRITE | be.PERSIST ]
  ]
})
export class EveSmartLightBaseAttributeModifier extends IInitialize
{

  /**
   * m_lifeTimeFormula (LifeTimeFormulas - enum LifeTimeFormulas) [READWRITE, PERSIST, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObject/Children/SmartLightSets/attributeModifiers/EveSmartLightBaseAttributeModifier_Blue.cpp:30); chooser LifetimeFormulaChooser (trinity/trinity/Eve/SpaceObject/Children/SmartLightSets/attributeModifiers/EveSmartLightBaseAttributeModifier_Blue.cpp:6).
   */
  @type.int32
  @type.enum("trinity.LifetimeFormula")
  @meta.ui({
    group: "LifeTimeValueSettings"
  })
  lifeTimeFormula = 0;

  /** m_activationOverLifetime (Tr2CurveScalarPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2CurveScalar")
  activationOverLifetime = null;

  /** m_activationValue (float) [READ] */
  @type.float32
  @meta.ui({
    group: "AttributeModifierBlending"
  })
  activationValue = 1;

  /** m_playTime (float) [READ] */
  @type.float32
  @meta.ui({
    group: "LifeTimeValueSettings"
  })
  playTime = 0;

  /** m_crossFadeDuration (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "AttributeModifierBlending",
    min: 0,
    max: 20
  })
  crossFadeDuration = 1;

  /** m_crossFadeIntensity (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "AttributeModifierBlending",
    min: 0.1,
    max: 10
  })
  crossFadeIntensity = 1;

  /**
   * Stores a field present in smart-light content but absent from the public Carbon header and exposure block.
   * Its meaning is unknown; this field has no effect on runtime crossfading.
   *
   * @adapted Persisted int32 compatibility field retained for content reads and writes; not Carbon parity.
   * @type {number}
   */
  @type.int32
  crossFadeCurve = 0;

  /** m_perInstanceOffset (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "LifeTimeValueSettings"
  })
  perInstanceOffset = 0;

  /** m_activationStrength (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "AttributeModifierBlending"
  })
  attributeMultiplier = 1;

  /** m_startsActive (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "AttributeModifierBlending"
  })
  startsActive = true;

  /** m_restartPlayTimeWhenInactive (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "LifeTimeValueSettings"
  })
  restartPlayTimeWhenInactive = true;

  /** m_finalActivationStrength (float) [READ] */
  @type.float32
  @meta.ui({
    group: "AttributeModifierBlending"
  })
  finalAttributeMultiplier = 1;

  /** m_active (bool) [READWRITE, PERSIST, NOTIFY] */


  @type.boolean
  @meta.ui({
    group: "AttributeModifierBlending"
  })
  active = true;

  /** m_delayedActivation (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "AttributeModifierBlending"
  })
  delayedActivation = 0;

  // Carbon-protected crossfade state (EveSmartLightBaseAttributeModifier.h:47-60).
  // subclasses write them (EveSmartLightAttributeModifierBucket::SetActive);
  // the rest is private.

  /**
   * m_isChangingActivation (bool) - crossfade in progress (EveSmartLightBaseAttributeModifier.h:49).
   *
   * @carbon
   */
  _isChangingActivation = false;

  /** Last `active` value applied by an edit path (JS-only change detection for the settle hook). */

  /**
   * m_activationValuePreMapped (float) - linear crossfade position before intensity mapping (h:57).
   *
   * @carbon
   */
  _activationValuePreMapped = 1;

  /**
   * m_lastActivationTimeStamp (float) - playTime captured on the last (de)activation (h:60).
   *
   * @carbon
   */
  _lastActivationTimeStamp = 0;

  /**
   * Seeds the crossfade state machine: a modifier authored active but not
   * starting active animates into its active state
   * (EveSmartLightBaseAttributeModifier.cpp:27-33).
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always true.
   */
  Initialize()
  {
    this._isChangingActivation = this.active && !this.startsActive;
    this._activationValuePreMapped = this._isChangingActivation ? 0 : (this.active ? 1 : 0);
    this.MapActivationValue();
    return true;
  }

  /**
   * Reacts to an `active` edit by restarting the crossfade from the current
   * (unmapped) position (EveSmartLightBaseAttributeModifier.cpp:35-48).
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {string} propertyName The changed member's name; only "active" is handled.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "active"))
    {
      this._isChangingActivation = true;
      if (this.crossFadeIntensity > 0)
      {
        this._activationValuePreMapped = Math.pow(this._activationValuePreMapped, 1 / this.crossFadeIntensity);
      }
      this.ResetPlayTime(this.active);
    }
    return true;
  }

  /**
   * Applies an activation state, optionally restarting the play time
   * (EveSmartLightBaseAttributeModifier.cpp:50-63).
   *
   * @implemented
   * @carbon
   * @param {boolean} active The activation state to apply.
   */
  ResetPlayTime(active)
  {
    if (active !== this.active)
    {
      this._isChangingActivation = true;
    }

    this.active = active;
    if (this.restartPlayTimeWhenInactive && !this.active)
    {
      this.playTime = 0;
    }
    this._lastActivationTimeStamp = this.playTime;
  }

  /**
   * Maps the linear crossfade position through the intensity power curve,
   * mirrored around the deactivating direction
   * (EveSmartLightBaseAttributeModifier.cpp:65-70).
   *
   * @implemented
   * @carbon
   */
  MapActivationValue()
  {
    const scaleValue = this.active ? this._activationValuePreMapped : 1 - this._activationValuePreMapped;
    const mapped = Math.pow(scaleValue, this.crossFadeIntensity);
    this.activationValue = this.active ? mapped : 1 - mapped;
  }

  /**
   * Advances the crossfade/delayed-activation state machine and folds the
   * parent multiplier into the final activation strength
   * (EveSmartLightBaseAttributeModifier.cpp:72-125).
   *
   * @implemented
   * @carbon
   * @param {number} parentActivationMultiplier The parent's activation multiplier, folded into the final strength.
   * @param {number} deltaTime The frame delta in seconds.
   */
  UpdateActivationStrength(parentActivationMultiplier, deltaTime)
  {
    if (this._isChangingActivation)
    {
      const activationTime = this._lastActivationTimeStamp + this.delayedActivation;
      if (this.playTime < activationTime && this.active)
      {
        if (parentActivationMultiplier > 0)
        {
          this.playTime += deltaTime;
        }
        return;
      }

      if (this.crossFadeDuration === 0)
      {
        this._activationValuePreMapped = this.active ? 1 : 0;
      }
      else
      {
        let valueAdjustment = deltaTime / this.crossFadeDuration;
        valueAdjustment = this.active ? valueAdjustment : -valueAdjustment;
        this._activationValuePreMapped = Math.min(1, Math.max(0, this._activationValuePreMapped + valueAdjustment));
      }

      this.MapActivationValue();

      const finishedActivating = this.active && this._activationValuePreMapped >= 1;
      const finishedDeActivating = !this.active && this._activationValuePreMapped <= 0;

      if (finishedActivating || finishedDeActivating)
      {
        this._isChangingActivation = false;
        if (finishedDeActivating && this.restartPlayTimeWhenInactive)
        {
          this.ResetChildren(false);
        }
        if (finishedActivating)
        {
          this.ResetChildren(true);
        }
      }
    }

    this.finalAttributeMultiplier = parentActivationMultiplier * this.attributeMultiplier * this.activationValue;

    if (this.finalAttributeMultiplier > 0)
    {
      this.playTime += deltaTime;
    }
  }

  /**
   * Final activation strength for one placement, multiplied by the optional
   * lifetime curve sampled per the lifetime formula
   * (EveSmartLightBaseAttributeModifier.cpp:127-151).
   *
   * @implemented
   * @carbon
   * @param {PlacementDataWithIdentifier} placement Supplies the lifetime and initial placement id the curve is sampled with.
   * @returns {number} The final attribute multiplier times the lifetime curve value.
   */
  GetActivationStrength(placement)
  {
    let activationMultiplier = 1;

    if (this.activationOverLifetime)
    {
      // The placement is read unchecked and the sums are float, as Carbon's are
      // (EveSmartLightBaseAttributeModifier.cpp:133-140).
      const idOffset = Math.fround(Math.fround(placement.initialPlacementID) * this.perInstanceOffset);
      switch (this.lifeTimeFormula)
      {
        case EveSmartLightBaseAttributeModifier.LifeTimeFormulas.PER_INSTANCE_LIFETIME:
          activationMultiplier = this.activationOverLifetime.GetValueAt(Math.fround(placement.lifeTime + idOffset));
          break;
        case EveSmartLightBaseAttributeModifier.LifeTimeFormulas.PER_MODIFIER_PLAYTIME:
          activationMultiplier = this.activationOverLifetime.GetValueAt(Math.fround(this.playTime + idOffset));
          break;
        case EveSmartLightBaseAttributeModifier.LifeTimeFormulas.STATIC:
          activationMultiplier = this.activationOverLifetime.GetValueAt(idOffset);
          break;
        default:
          break;
      }
    }

    return this.finalAttributeMultiplier * activationMultiplier;
  }

  /**
   * Carbon declares ResetChildren inline empty on the base (EveSmartLightBaseAttributeModifier.h:41).
   *
   * @implemented
   * @carbon
   * @param {boolean} _parentActive The parent's activation state; unused by this empty default.
   */
  ResetChildren(_parentActive)
  {
  }

  /** @carbon */
  static LifeTimeFormulas = LifeTimeFormulas;

}
