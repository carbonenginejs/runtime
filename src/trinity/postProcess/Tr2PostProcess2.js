import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/PostProcess/Tr2PostProcess2.h
// Source: trinity/trinity/PostProcess/Tr2PostProcess2.cpp
import { type } from "#schema";
import { Tr2PPDepthOfFieldEffect } from "./effect/Tr2PPDepthOfFieldEffect.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../core/context/Tr2RenderContext.js";
import { Quality } from "../generated/postProcess/enums.js";
import { BlueList } from "#blue";
import { Tr2PPLutEffect } from "./effect/Tr2PPLutEffect.js";
import { Tr2AccumulatedGenericEffects } from "./effect/Tr2AccumulatedGenericEffects.js";


/**
 * The authored post-process chain as one slot per effect kind plus a LUT list,
 * with per-effect quality thresholds deciding which of them a frame is allowed
 * to use.
 */
@be.define({
  name: "Tr2PostProcess2",
  // Tr2PostProcess2.h:42-43: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // Tr2PostProcess2_Blue.cpp:10-31, in Carbon's order.
  members: [
    [ be.ATTR, "signalLoss", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "godRays", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloom", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "dynamicExposure", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "filmGrain", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "desaturate", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "fade", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "luts", be.READ | be.PERSIST ],
    [ be.ATTR, "lut", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "vignette", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "fog", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "depthOfField", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "taa", be.READWRITE ],
    [ be.ATTR, "tonemapping", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "colorCorrection", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "genericEffect", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sharpeningStrength", be.READWRITE | be.PERSIST ]
  ]
})
export class Tr2PostProcess2 extends IRoot
{

  // Carbon exposes this as a registered engine setting. Keeping it static makes
  // the graph deterministic while allowing a concrete backend to configure it.

  /** m_signalLoss (Tr2PPSignalLossEffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2PPSignalLossEffect")
  signalLoss = null;

  /** m_godRays (Tr2PPGodRaysEffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2PPGodRaysEffect")
  godRays = null;

  /** m_bloom (Tr2PPBloomEffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2PPBloomEffect")
  bloom = null;

  /** m_dynamicExposure (Tr2PPDynamicExposureEffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2PPDynamicExposureEffect")
  dynamicExposure = null;

  /** m_filmGrain (Tr2PPFilmGrainEffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2PPFilmGrainEffect")
  filmGrain = null;

  /** m_desaturate (Tr2PPDesaturateEffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2PPDesaturateEffect")
  desaturate = null;

  /** m_fade (Tr2PPFadeEffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2PPFadeEffect")
  fade = null;

  /** m_luts (PTr2PPLutEffectVector) [READ, PERSIST] */
  @type.list("Tr2PPLutEffect")
  luts = new BlueList();

  /** m_lut (Tr2PPLutEffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2PPLutEffect")
  lut = null;

  /** m_vignette (Tr2PPVignetteEffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2PPVignetteEffect")
  vignette = null;

  /** m_fog (Tr2PPFogEffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2PPFogEffect")
  fog = null;

  /** m_depthOfField (Tr2PPDepthOfFieldEffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2PPDepthOfFieldEffect")
  depthOfField = null;

  /** m_taa (Tr2PPTaaEffectPtr) [READWRITE] */
  @type.object.ref("Tr2PPTaaEffect")
  taa = null;

  /** m_tonemapping (Tr2PPTonemappingEffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2PPTonemappingEffect")
  tonemapping = null;

  /** m_colorCorrection (Tr2PPColorCorrectionEffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2PPColorCorrectionEffect")
  colorCorrection = null;

  /** m_generic (Tr2PPGenericEffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2PPGenericEffect")
  genericEffect = null;

  /** @carbon */
  exposureAdjustment = 0;

  /**
   * `m_sharpeningStrength`: the CAS sharpening strength, 0 to 1. A member of
   * Carbon HEAD (2276880b, Tr2PostProcess2.h:89, exposed at
   * Tr2PostProcess2_Blue.cpp:31), not of v7.0.1, which this port follows.
   * The renderer reads it only while
   * `Tr2PostProcessRenderer.useSharpeningStrength` is on.
   */
  @type.float32
  sharpeningStrength = 0.5;

  /**
   * The generic effects the renderer draws, per execution slot, as AccumulateGenericEffects filled them when the
   * scene merged its post-process sources. Carbon: m_genericEffects (Tr2PostProcess2.h:91).
   * @type {Tr2AccumulatedGenericEffects}
   * @carbon
   */
  genericEffects = new Tr2AccumulatedGenericEffects();

  /**
   * Returns the -1 mip LOD bias temporal anti-aliasing requires when TAA is
   * active, and 0 otherwise.
   *
   * @implemented
   * @returns {number} -1 or 0.
   * @carbon
   */
  GetMipLodBias()
  {
    return Tr2PostProcess2.IsEffectActive(this.taa) ? -1 : 0;
  }

  /**
   * Collects the LUT effects with a positive influence - the single lut slot first, then the list - sorted by ascending influence. Carbon's misspelling of the name is preserved.
   *
   * @implemented
   * @param {Array} container caller-owned array, cleared and refilled in place
   * @param {number} [qualitySetting=Tr2PostProcess2.HIGH] The quality setting: LOW, MEDIUM or HIGH.
   * @returns {Array} the same container, left untouched when the quality setting is below LOW
   * @carbon
   */
  GetAvilableSortedLuts(container, qualitySetting = Tr2PostProcess2.HIGH)
  {
    if (qualitySetting < Tr2PostProcess2.LOW) return container;
    container.length = 0;
    if (Tr2PostProcess2.IsEffectActive(this.lut)) container.push(this.lut);
    for (let i = 0; i < this.luts.length; i++)
    {
      const lut = this.luts[i];
      if (Tr2PostProcess2.IsEffectActive(lut)) container.push(lut);
    }
    container.sort((a, b) => Number(a.influence) - Number(b.influence));
    return container;
  }

  /**
   * Appends a LUT effect to the list.
   *
   * @implemented
   * @param {Tr2PPLutEffect} effect The LUT effect.
   * @carbon
   */
  AddLut(effect)
  {
    this.luts.Append(effect);
  }

  /**
   * Empties the LUT list in place, leaving the single lut slot alone.
   *
   * @implemented
   * @carbon
   */
  ClearLuts()
  {
    this.luts.Clear();
  }

  /**
   * Returns the signal-loss effect when it is active with a positive strength
   * and the quality setting is at least LOW, otherwise null.
   *
   * @param {number} [quality=Tr2PostProcess2.HIGH] The quality setting: LOW, MEDIUM or HIGH.
   * @returns {?Tr2PPSignalLossEffect} The effect, or null.
   * @carbon
   */
  GetSignalLossIfAvailable(quality = Tr2PostProcess2.HIGH)
  {
    return Tr2PostProcess2.GetIfAvailable(this.signalLoss, quality, Tr2PostProcess2.LOW);
  }

  /**
   * Returns the god-rays effect when it is active with a positive intensity and
   * the quality setting is HIGH, otherwise null.
   *
   * @param {number} [quality=Tr2PostProcess2.HIGH] The quality setting: LOW, MEDIUM or HIGH.
   * @returns {?Tr2PPGodRaysEffect} The effect, or null.
   * @carbon
   */
  GetGodRaysIfAvailable(quality = Tr2PostProcess2.HIGH)
  {
    return Tr2PostProcess2.GetIfAvailable(this.godRays, quality, Tr2PostProcess2.HIGH);
  }

  /**
   * Returns the bloom effect when it is active and the quality setting is at
   * least MEDIUM, otherwise null.
   *
   * @param {number} [quality=Tr2PostProcess2.HIGH] The quality setting: LOW, MEDIUM or HIGH.
   * @returns {?Tr2PPBloomEffect} The effect, or null.
   * @carbon
   */
  GetBloomIfAvailable(quality = Tr2PostProcess2.HIGH)
  {
    return Tr2PostProcess2.GetIfAvailable(this.bloom, quality, Tr2PostProcess2.MEDIUM);
  }

  /**
   * Returns the dynamic-exposure effect when it is active and the quality
   * setting meets DynamicExposureQualityRequirement, otherwise null.
   *
   * @adapted null on a backend without compute: the histogram passes are compute,
   *   so nothing would write the exposure buffer, and the tonemap and TAA would
   *   multiply the whole image by its zeros.
   * @param {number} [quality=Tr2PostProcess2.HIGH] The quality setting: LOW, MEDIUM or HIGH.
   * @returns {?Tr2PPDynamicExposureEffect} The effect, or null.
   * @carbon
   */
  GetDynamicExposureIfAvailable(quality = Tr2PostProcess2.HIGH)
  {
    if (Tr2RenderContext_GetMainThreadRenderContext().GetCaps().SUPPORTS_COMPUTE === false) return null;

    return Tr2PostProcess2.GetIfAvailable(this.dynamicExposure, quality, Tr2PostProcess2.DynamicExposureQualityRequirement);
  }

  /**
   * Returns the film-grain effect when it is active with a positive intensity
   * and the quality setting is HIGH, otherwise null.
   *
   * @param {number} [quality=Tr2PostProcess2.HIGH] The quality setting: LOW, MEDIUM or HIGH.
   * @returns {?Tr2PPFilmGrainEffect} The effect, or null.
   * @carbon
   */
  GetFilmGrainIfAvailable(quality = Tr2PostProcess2.HIGH)
  {
    return Tr2PostProcess2.GetIfAvailable(this.filmGrain, quality, Tr2PostProcess2.HIGH);
  }

  /**
   * Returns the desaturate effect when it is active and the quality setting is
   * at least MEDIUM, otherwise null.
   *
   * @param {number} [quality=Tr2PostProcess2.HIGH] The quality setting: LOW, MEDIUM or HIGH.
   * @returns {?Tr2PPDesaturateEffect} The effect, or null.
   * @carbon
   */
  GetDesaturateIfAvailable(quality = Tr2PostProcess2.HIGH)
  {
    return Tr2PostProcess2.GetIfAvailable(this.desaturate, quality, Tr2PostProcess2.MEDIUM);
  }

  /**
   * Returns the fade effect when it is active with a positive intensity and the
   * quality setting is at least LOW, otherwise null.
   *
   * @param {number} [quality=Tr2PostProcess2.HIGH] The quality setting: LOW, MEDIUM or HIGH.
   * @returns {?Tr2PPFadeEffect} The effect, or null.
   * @carbon
   */
  GetFadeIfAvailable(quality = Tr2PostProcess2.HIGH)
  {
    return Tr2PostProcess2.GetIfAvailable(this.fade, quality, Tr2PostProcess2.LOW);
  }

  /**
   * Returns the vignette effect when it is active with both intensity and
   * opacity positive and the quality setting is at least MEDIUM, otherwise null.
   *
   * @param {number} [quality=Tr2PostProcess2.HIGH] The quality setting: LOW, MEDIUM or HIGH.
   * @returns {?Tr2PPVignetteEffect} The effect, or null.
   * @carbon
   */
  GetVignetteIfAvailable(quality = Tr2PostProcess2.HIGH)
  {
    return Tr2PostProcess2.GetIfAvailable(this.vignette, quality, Tr2PostProcess2.MEDIUM, effect => Number(effect.intensity) > 0 && Number(effect.opacity) > 0);
  }

  /**
   * Returns the fog effect when it is active with a positive intensity and the
   * quality setting is HIGH, otherwise null.
   *
   * @param {number} [quality=Tr2PostProcess2.HIGH] The quality setting: LOW, MEDIUM or HIGH.
   * @returns {?Tr2PPFogEffect} The effect, or null.
   * @carbon
   */
  GetFogIfAvailable(quality = Tr2PostProcess2.HIGH)
  {
    return Tr2PostProcess2.GetIfAvailable(this.fog, quality, Tr2PostProcess2.HIGH);
  }

  /**
   * Returns the temporal anti-aliasing effect when it is active and the quality
   * setting is at least LOW, otherwise null.
   *
   * @param {number} [quality=Tr2PostProcess2.HIGH] The quality setting: LOW, MEDIUM or HIGH.
   * @returns {?Tr2PPTaaEffect} The effect, or null.
   * @carbon
   */
  GetTaaIfAvailable(quality = Tr2PostProcess2.HIGH)
  {
    return Tr2PostProcess2.GetIfAvailable(this.taa, quality, Tr2PostProcess2.LOW);
  }

  /**
   * Carbon GetDepthOfFieldIfAvailable (Tr2PostProcess2.cpp:170-173): the
   * effect when it is active and the quality setting is HIGH, otherwise null.
   * Its IsActive carries the `postprocessDofEnabled` setting and the scale.
   *
   * @param {number} [quality=Tr2PostProcess2.HIGH] The quality setting: LOW, MEDIUM or HIGH.
   * @returns {?Tr2PPDepthOfFieldEffect} The effect, or null.
   * @carbon
   */
  GetDepthOfFieldIfAvailable(quality = Tr2PostProcess2.HIGH)
  {
    return Tr2PostProcess2.GetIfAvailable(this.depthOfField, quality, Tr2PostProcess2.HIGH);
  }

  /**
   * Returns the tonemapping effect when it is active and the quality setting is
   * at least LOW, otherwise null.
   *
   * @param {number} [quality=Tr2PostProcess2.HIGH] The quality setting: LOW, MEDIUM or HIGH.
   * @returns {?Tr2PPTonemappingEffect} The effect, or null.
   * @carbon
   */
  GetTonemappingIfAvailable(quality = Tr2PostProcess2.HIGH)
  {
    return Tr2PostProcess2.GetIfAvailable(this.tonemapping, quality, Tr2PostProcess2.LOW);
  }

  /**
   * Returns the colour-correction effect when it is active and the quality
   * setting is at least LOW, otherwise null.
   *
   * @param {number} [quality=Tr2PostProcess2.HIGH] The quality setting: LOW, MEDIUM or HIGH.
   * @returns {?Tr2PPColorCorrectionEffect} The effect, or null.
   * @carbon
   */
  GetColorCorrectionIfAvailable(quality = Tr2PostProcess2.HIGH)
  {
    return Tr2PostProcess2.GetIfAvailable(this.colorCorrection, quality, Tr2PostProcess2.LOW);
  }

  /**
   * Returns the generic effect when it is active and the quality setting meets
   * the floor the effect itself declares, otherwise null. Carbon: Tr2PostProcess2::GetGenericEffectIfAvailable
   * (Tr2PostProcess2.cpp:200-207).
   *
   * @implemented
   * @param {number} [quality=Tr2PostProcess2.HIGH] The quality setting: LOW, MEDIUM or HIGH.
   * @returns {?Tr2PPGenericEffect} The effect, or null.
   * @carbon
   */
  GetGenericEffectIfAvailable(quality = Tr2PostProcess2.HIGH)
  {
    if (this.genericEffect)
    {
      return Tr2PostProcess2.GetIfAvailable(this.genericEffect, quality, this.genericEffect.quality);
    }
    return null;
  }

  /**
   * Installs the signal-loss effect; null clears the slot.
   *
   * @param {?Tr2PPSignalLossEffect} effect The effect, or null.
   * @carbon
   */
  SetSignalLoss(effect)
  {
    this.signalLoss = effect;
  }

  /**
   * Installs the god-rays effect; null clears the slot.
   *
   * @param {?Tr2PPGodRaysEffect} effect The effect, or null.
   * @carbon
   */
  SetGodRays(effect)
  {
    this.godRays = effect;
  }

  /**
   * Installs the bloom effect; null clears the slot.
   *
   * @param {?Tr2PPBloomEffect} effect The effect, or null.
   * @carbon
   */
  SetBloom(effect)
  {
    this.bloom = effect;
  }

  /**
   * Installs the dynamic-exposure effect; null clears the slot.
   *
   * @param {?Tr2PPDynamicExposureEffect} effect The effect, or null.
   * @carbon
   */
  SetDynamicExposure(effect)
  {
    this.dynamicExposure = effect;
  }

  /**
   * Installs the film-grain effect; null clears the slot.
   *
   * @param {?Tr2PPFilmGrainEffect} effect The effect, or null.
   * @carbon
   */
  SetFilmGrain(effect)
  {
    this.filmGrain = effect;
  }

  /**
   * Installs the desaturate effect; null clears the slot.
   *
   * @param {?Tr2PPDesaturateEffect} effect The effect, or null.
   * @carbon
   */
  SetDesaturate(effect)
  {
    this.desaturate = effect;
  }

  /**
   * Installs the fade effect; null clears the slot.
   *
   * @param {?Tr2PPFadeEffect} effect The effect, or null.
   * @carbon
   */
  SetFade(effect)
  {
    this.fade = effect;
  }

  /**
   * Installs the vignette effect; null clears the slot.
   *
   * @param {?Tr2PPVignetteEffect} effect The effect, or null.
   * @carbon
   */
  SetVignette(effect)
  {
    this.vignette = effect;
  }

  /**
   * Installs the fog effect; null clears the slot.
   *
   * @param {?Tr2PPFogEffect} effect The effect, or null.
   * @carbon
   */
  SetFog(effect)
  {
    this.fog = effect;
  }

  /**
   * Installs the temporal anti-aliasing effect; null clears the slot,
   * which also drops the mip LOD bias.
   *
   * @param {?Tr2PPTaaEffect} effect The effect, or null.
   * @carbon
   */
  SetTaa(effect)
  {
    this.taa = effect;
  }

  /**
   * Installs the depth-of-field effect; null clears the slot.
   *
   * @param {?Tr2PPDepthOfFieldEffect} effect The effect, or null.
   * @carbon
   */
  SetDepthOfField(effect)
  {
    this.depthOfField = effect;
  }

  /**
   * Installs the tonemapping effect; null clears the slot.
   *
   * @param {?Tr2PPTonemappingEffect} effect The effect, or null.
   * @carbon
   */
  SetTonemapping(effect)
  {
    this.tonemapping = effect;
  }

  /**
   * Installs the colour-correction effect; null clears the slot.
   *
   * @param {?Tr2PPColorCorrectionEffect} effect The effect, or null.
   * @carbon
   */
  SetColorCorrection(effect)
  {
    this.colorCorrection = effect;
  }

  /**
   * Installs the generic effect; null clears the slot.
   *
   * @param {?Tr2PPGenericEffect} effect The effect, or null.
   * @carbon
   */
  SetGenericEffect(effect)
  {
    this.genericEffect = effect;
  }

  static Quality = Quality;

  static LOW = 0;

  static MEDIUM = 1;

  static HIGH = 2;

  static COUNT = 3;

  static DynamicExposureQualityRequirement = Tr2PostProcess2.MEDIUM;

  /**
   * Whether an effect contributes: Carbon's `effect && effect->IsActive()`
   * (Tr2PostProcess2.cpp:10). Every effect is a Tr2PPEffect, whose IsActive
   * each subclass refines.
   *
   * @param {?Tr2PPEffect} effect The effect, or null.
   * @returns {boolean} True when the effect is set and active.
   */
  static IsEffectActive(effect)
  {
    return !!effect && effect.IsActive();
  }

  /**
   * Returns the effect when it is active and the quality setting meets the
   * minimum the effect requires, otherwise null; the shared body behind every
   * Get*IfAvailable accessor.
   *
   * @param {?Tr2PPEffect} effect The effect, or null.
   * @param {number} qualitySetting The quality setting: LOW, MEDIUM or HIGH.
   * @param {number} minimumQuality The lowest quality setting the effect is used at.
   * @returns {?Tr2PPEffect} The effect, or null.
   */
  static GetIfAvailable(effect, qualitySetting, minimumQuality)
  {
    return Tr2PostProcess2.IsEffectActive(effect) && qualitySetting >= minimumQuality ? effect : null;
  }
}
