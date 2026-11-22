import { exposure as be } from "#be";
import { IRoot } from "../../blue/exposure/IRoot.js";
// Source: trinity/trinity/PostProcess/Tr2PostProcess2.h
// Source: trinity/trinity/PostProcess/Tr2PostProcess2.cpp
import { type } from "#schema";
import { Tr2PPDepthOfFieldEffect } from "./effect/Tr2PPDepthOfFieldEffect.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../core/context/Tr2RenderContext.js";
import { Quality } from "../generated/postProcess/enums.js";
import { BlueList } from "#blue";
import { Tr2PPLutEffect } from "./effect/Tr2PPLutEffect.js";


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

  @type.object.ref("Tr2PPSignalLossEffect")
  signalLoss = null;

  @type.object.ref("Tr2PPGodRaysEffect")
  godRays = null;

  @type.object.ref("Tr2PPBloomEffect")
  bloom = null;

  @type.object.ref("Tr2PPDynamicExposureEffect")
  dynamicExposure = null;

  @type.object.ref("Tr2PPFilmGrainEffect")
  filmGrain = null;

  @type.object.ref("Tr2PPDesaturateEffect")
  desaturate = null;

  @type.object.ref("Tr2PPFadeEffect")
  fade = null;

  @type.list("Tr2PPLutEffect")
  luts = new BlueList(Tr2PPLutEffect, { className: "Tr2PPLutEffect" });

  @type.object.ref("Tr2PPLutEffect")
  lut = null;

  @type.object.ref("Tr2PPVignetteEffect")
  vignette = null;

  @type.object.ref("Tr2PPFogEffect")
  fog = null;

  @type.object.ref("Tr2PPDepthOfFieldEffect")
  depthOfField = null;

  @type.object.ref("Tr2PPTaaEffect")
  taa = null;

  @type.object.ref("Tr2PPTonemappingEffect")
  tonemapping = null;

  @type.object.ref("Tr2PPColorCorrectionEffect")
  colorCorrection = null;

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
   * Returns the -1 mip LOD bias temporal anti-aliasing requires when TAA is
   * active, and 0 otherwise.
   *
   * @implemented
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
   * @returns {Array} the same container, left untouched when the quality setting is below LOW
   * @carbon
   */

  GetAvilableSortedLuts(container, qualitySetting = Tr2PostProcess2.HIGH)
  {
    if (qualitySetting < Tr2PostProcess2.LOW) return container;
    container.length = 0;
    if (Tr2PostProcess2.IsEffectActive(this.lut)) container.push(this.lut);
    for (const lut of this.luts)
    {
      if (Tr2PostProcess2.IsEffectActive(lut)) container.push(lut);
    }
    container.sort((a, b) => Number(a.influence) - Number(b.influence));
    return container;
  }

  /**
   * Appends a LUT effect to the list; a nullish argument is stored as an
   * explicit null entry.
   *
   * @implemented
   * @carbon
   */

  AddLut(effect)
  {
    this.luts.push(effect ?? null);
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
   * @carbon
   */

  GetColorCorrectionIfAvailable(quality = Tr2PostProcess2.HIGH)
  {
    return Tr2PostProcess2.GetIfAvailable(this.colorCorrection, quality, Tr2PostProcess2.LOW);
  }

  /**
   * Returns the generic effect when it is active and the quality setting meets
   * the floor the effect itself declares, otherwise null.
   *
   * @carbon
   */

  GetGenericEffectIfAvailable(quality = Tr2PostProcess2.HIGH)
  {
    return Tr2PostProcess2.GetIfAvailable(this.genericEffect, quality, Number(this.genericEffect?.quality ?? Tr2PostProcess2.MEDIUM));
  }

  /**
   * Installs the signal-loss effect; a nullish value clears the slot.
   *
   * @carbon
   */

  SetSignalLoss(effect)
  {
    this.signalLoss = effect ?? null;
  }

  /**
   * Installs the god-rays effect; a nullish value clears the slot.
   *
   * @carbon
   */

  SetGodRays(effect)
  {
    this.godRays = effect ?? null;
  }

  /**
   * Installs the bloom effect; a nullish value clears the slot.
   *
   * @carbon
   */

  SetBloom(effect)
  {
    this.bloom = effect ?? null;
  }

  /**
   * Installs the dynamic-exposure effect; a nullish value clears the slot.
   *
   * @carbon
   */

  SetDynamicExposure(effect)
  {
    this.dynamicExposure = effect ?? null;
  }

  /**
   * Installs the film-grain effect; a nullish value clears the slot.
   *
   * @carbon
   */

  SetFilmGrain(effect)
  {
    this.filmGrain = effect ?? null;
  }

  /**
   * Installs the desaturate effect; a nullish value clears the slot.
   *
   * @carbon
   */

  SetDesaturate(effect)
  {
    this.desaturate = effect ?? null;
  }

  /**
   * Installs the fade effect; a nullish value clears the slot.
   *
   * @carbon
   */

  SetFade(effect)
  {
    this.fade = effect ?? null;
  }

  /**
   * Installs the vignette effect; a nullish value clears the slot.
   *
   * @carbon
   */

  SetVignette(effect)
  {
    this.vignette = effect ?? null;
  }

  /**
   * Installs the fog effect; a nullish value clears the slot.
   *
   * @carbon
   */

  SetFog(effect)
  {
    this.fog = effect ?? null;
  }

  /**
   * Installs the temporal anti-aliasing effect; a nullish value clears the slot,
   * which also drops the mip LOD bias.
   *
   * @carbon
   */

  SetTaa(effect)
  {
    this.taa = effect ?? null;
  }

  /**
   * Installs the depth-of-field effect; a nullish value clears the slot.
   *
   * @carbon
   */

  SetDepthOfField(effect)
  {
    this.depthOfField = effect ?? null;
  }

  /**
   * Installs the tonemapping effect; a nullish value clears the slot.
   *
   * @carbon
   */

  SetTonemapping(effect)
  {
    this.tonemapping = effect ?? null;
  }

  /**
   * Installs the colour-correction effect; a nullish value clears the slot.
   *
   * @carbon
   */

  SetColorCorrection(effect)
  {
    this.colorCorrection = effect ?? null;
  }

  /**
   * Installs the generic effect; a nullish value clears the slot.
   *
   * @carbon
   */

  SetGenericEffect(effect)
  {
    this.genericEffect = effect ?? null;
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
   */
  static IsEffectActive(effect)
  {
    return !!effect && effect.IsActive();
  }

  /**
   * Returns the effect when it is active and the quality setting meets the
   * minimum the effect requires, otherwise null; the shared body behind every
   * Get*IfAvailable accessor.
   */
  static GetIfAvailable(effect, qualitySetting, minimumQuality)
  {
    return Tr2PostProcess2.IsEffectActive(effect) && qualitySetting >= minimumQuality ? effect : null;
  }
}
