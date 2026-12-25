import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/PostProcess/Tr2PostProcessAttributes.h
// Source: trinity/trinity/PostProcess/Tr2PostProcessAttributes.cpp
// Source: trinity/trinity/PostProcess/Tr2PostProcessAttributes_Blue.cpp
import { vec2 } from "#math/vec2";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { meta, type } from "#schema";
import { Tr2PPBloomEffect } from "./effect/Tr2PPBloomEffect.js";
import { Tr2PPColorCorrectionEffect } from "./effect/Tr2PPColorCorrectionEffect.js";
import { Tr2PPDepthOfFieldEffect } from "./effect/Tr2PPDepthOfFieldEffect.js";
import { Tr2PPDesaturateEffect } from "./effect/Tr2PPDesaturateEffect.js";
import { Tr2PPFadeEffect } from "./effect/Tr2PPFadeEffect.js";
import { Tr2PPFilmGrainEffect } from "./effect/Tr2PPFilmGrainEffect.js";
import { Tr2PPLutEffect } from "./effect/Tr2PPLutEffect.js";
import { Tr2PPSignalLossEffect } from "./effect/Tr2PPSignalLossEffect.js";
import { Tr2PPVignetteEffect } from "./effect/Tr2PPVignetteEffect.js";
import { AttributeType, Priority } from "../generated/postProcess/enums.js";
import { blue, BlueList } from "#blue";
import { Tr2PPGenericEffect } from "./effect/Tr2PPGenericEffect.js";
import { Tr2AccumulatedGenericEffects } from "./effect/Tr2AccumulatedGenericEffects.js";


/**
 * One post-process volume's contribution: a value and an enable flag per
 * attribute, plus the priority band and intensity that weight it when several
 * volumes are blended together.
 */
@be.define({
  name: "Tr2PostProcessAttributes",
  // Tr2PostProcessAttributes.h:16-17: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // Tr2PostProcessAttributes_Blue.cpp:33-116, in Carbon's order.
  members: [
    [ be.ATTR_CHOOSER, "priority", be.READWRITE | be.PERSIST | be.ENUM, "trinity.PostProcessEnums.Priority" ],
    [ be.ATTR, "intensity", be.READ ],
    [ be.ATTR, "signalLossIntensityEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "signalLossIntensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomBrightnessEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomBrightness", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomLuminanceThresholdEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomLuminanceThreshold", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomLuminanceScaleEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomLuminanceScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomSizeScaleEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomSizeScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomDirectionalWeightEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomDirectionalWeight", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomStepSize1Enabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomStepSize1", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomStepSize2Enabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomStepSize2", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomStepSize3Enabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomStepSize3", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomStepSize4Enabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomStepSize4", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomStepSize5Enabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomStepSize5", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomStepSize6Enabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomStepSize6", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomStepTint1Enabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomStepTint1", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomStepTint2Enabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomStepTint2", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomStepTint3Enabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomStepTint3", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomStepTint4Enabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomStepTint4", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomStepTint5Enabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomStepTint5", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomStepTint6Enabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bloomStepTint6", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "grimeIntensityEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "grimeIntensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "grimePathEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "grimePath", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "exposureAdjustmentEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "exposureAdjustment", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "filmGrainIntensityEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "filmGrainIntensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "filmGrainSizeEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "filmGrainSize", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "filmGrainDensityEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "filmGrainDensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "filmGrainContrastEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "filmGrainContrast", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "filmGrainBrightnessModifierEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "filmGrainBrightnessModifier", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "filmGrainColoredEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "filmGrainColored", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "filmGrainColorAmountEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "filmGrainColorAmount", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "saturationEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "saturation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "fadeIntensityEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "fadeIntensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "fadeColorEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "fadeColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lutIntensityEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lutIntensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lutPathEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lutPath", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "vignetteIntensityEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "vignetteIntensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "vignetteOpacityEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "vignetteOpacity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "vignetteColorEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "vignetteColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "vignetteDetail1SizeEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "vignetteDetail1Size", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "vignetteDetail1ScrollEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "vignetteDetail1Scroll", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "vignetteDetail2SizeEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "vignetteDetail2Size", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "vignetteDetail2ScrollEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "vignetteDetail2Scroll", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "vignetteShapePathEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "vignetteShapePath", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "vignetteDetailPathEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "vignetteDetailPath", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "vignetteSineFrequencyEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "vignetteSineFrequency", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "vignetteMinSineFrequencyEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "vignetteMinSineFrequency", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "vignetteMaxSineFrequencyEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "vignetteMaxSineFrequency", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "depthOfFieldScaleEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "depthOfFieldScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "depthOfFieldFocalDistanceEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "depthOfFieldFocalDistance", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "depthOfFieldFocalLengthEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "depthOfFieldFocalLength", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "depthOfFieldShapeEnabled", be.READWRITE | be.PERSIST | be.PERSIST ],
    [ be.ATTR_CHOOSER, "depthOfFieldShape", be.READWRITE | be.PERSIST | be.ENUM, "trinity.Tr2Bokeh.Shape" ],
    [ be.ATTR, "whiteTemperatureEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "whiteTemperature", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "whiteTintEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "whiteTint", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "colorSaturationEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "colorSaturation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "colorContrastEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "colorContrast", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "colorGammaEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "colorGamma", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "colorGainEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "colorGain", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "colorOffsetEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "colorOffset", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "genericEffects", be.READ | be.PERSIST ]
  ]
})

export class Tr2PostProcessAttributes extends IRoot
{

  /**
   * Priority band used to order volume blending; higher bands consume contribution weight before lower bands.
   * @type {number}
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/PostProcess/Tr2PostProcessAttributes_Blue.cpp:38); chooser Tr2PostProcessPriorityChooser (trinity/trinity/PostProcess/Tr2PostProcessAttributes_Blue.cpp:9).
   */
  @type.int32
  @type.enum("trinity.PostProcessEnums.Priority")
  priority = Tr2PostProcessAttributes.MEDIUM_PRIORITY;

  /**
   * Runtime volume contribution weight used to normalize enabled attributes within each priority band.
   * @type {number}
   */
  @type.float32
  intensity = 0;

  /**
   * Includes this volume's signalLossIntensity setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Signal Loss"
  })
  signalLossIntensityEnabled = false;

  /**
   * Strength sent to the signal-loss distortion effect; native authoring range is zero to one, without a clamp here.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Signal Loss",
    min: 0,
    max: 1
  })
  signalLossIntensity = 0;

  /**
   * Includes this volume's bloomBrightness setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Bloom"
  })
  bloomBrightnessEnabled = false;

  /**
   * Multiplier controlling the bloom contribution added to the image.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Bloom",
    min: 0,
    max: 25
  })
  bloomBrightness = 0;

  /**
   * Includes this volume's bloomLuminanceThreshold setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Bloom"
  })
  bloomLuminanceThresholdEnabled = false;

  /**
   * Brightness cutoff sent to the bloom high-pass filter to select bright image regions.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Bloom",
    min: 0,
    max: 25
  })
  bloomLuminanceThreshold = 0;

  /**
   * Includes this volume's bloomLuminanceScale setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Bloom"
  })
  bloomLuminanceScaleEnabled = false;

  /**
   * Scale sent to the bloom high-pass filter for luminance above its threshold.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Bloom",
    min: 0,
    max: 25
  })
  bloomLuminanceScale = 0;

  /**
   * Includes this volume's bloomSizeScale setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Bloom"
  })
  bloomSizeScaleEnabled = false;

  /**
   * Global bloom-radius factor; radius is mip maximum dimension times this factor times the step size times 0.01.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Bloom",
    min: 0,
    max: 64
  })
  bloomSizeScale = 4;

  /**
   * Includes this volume's bloomDirectionalWeight setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Bloom"
  })
  bloomDirectionalWeightEnabled = false;

  /**
   * Bloom shape control: negative selects a horizontal flare, positive a cross, and zero no directional shape.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Bloom",
    min: -1,
    max: 1
  })
  bloomDirectionalWeight = 0;

  /**
   * Includes this volume's bloomStepSize1 setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Bloom"
  })
  bloomStepSize1Enabled = false;

  /**
   * Radius factor for bloom stage 1; multiplied by bloomSizeScale and the current mip maximum dimension times 0.01.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Bloom",
    min: 0,
    max: 4
  })
  bloomStepSize1 = 0.3;

  /**
   * Includes this volume's bloomStepSize2 setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Bloom"
  })
  bloomStepSize2Enabled = false;

  /**
   * Radius factor for bloom stage 2; multiplied by bloomSizeScale and the current mip maximum dimension times 0.01.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Bloom",
    min: 0,
    max: 8
  })
  bloomStepSize2 = 1;

  /**
   * Includes this volume's bloomStepSize3 setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Bloom"
  })
  bloomStepSize3Enabled = false;

  /**
   * Radius factor for bloom stage 3; multiplied by bloomSizeScale and the current mip maximum dimension times 0.01.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Bloom",
    min: 0,
    max: 16
  })
  bloomStepSize3 = 2;

  /**
   * Includes this volume's bloomStepSize4 setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Bloom"
  })
  bloomStepSize4Enabled = false;

  /**
   * Radius factor for bloom stage 4; multiplied by bloomSizeScale and the current mip maximum dimension times 0.01.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Bloom",
    min: 0,
    max: 32
  })
  bloomStepSize4 = 10;

  /**
   * Includes this volume's bloomStepSize5 setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Bloom"
  })
  bloomStepSize5Enabled = false;

  /**
   * Radius factor for bloom stage 5; multiplied by bloomSizeScale and the current mip maximum dimension times 0.01.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Bloom",
    min: 0,
    max: 64
  })
  bloomStepSize5 = 30;

  /**
   * Includes this volume's bloomStepSize6 setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Bloom"
  })
  bloomStepSize6Enabled = false;

  /**
   * Radius factor for bloom stage 6; multiplied by bloomSizeScale and the current mip maximum dimension times 0.01.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Bloom",
    min: 0,
    max: 128
  })
  bloomStepSize6 = 64;

  /**
   * Includes this volume's bloomStepTint1 setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Bloom"
  })
  bloomStepTint1Enabled = false;

  /**
   * Four-component color weight for bloom stage 1; its RGB channels tint that stage's Gaussian blur contribution.
   * @type {Float32Array}
   */
  @type.color
  @meta.ui({
    group: "Bloom"
  })
  bloomStepTint1 = vec4.fromValues(0.3465, 0.3465, 0.3465, 0.3465);

  /**
   * Includes this volume's bloomStepTint2 setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Bloom"
  })
  bloomStepTint2Enabled = false;

  /**
   * Four-component color weight for bloom stage 2; its RGB channels tint that stage's Gaussian blur contribution.
   * @type {Float32Array}
   */
  @type.color
  @meta.ui({
    group: "Bloom"
  })
  bloomStepTint2 = vec4.fromValues(0.138, 0.138, 0.138, 0.138);

  /**
   * Includes this volume's bloomStepTint3 setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Bloom"
  })
  bloomStepTint3Enabled = false;

  /**
   * Four-component color weight for bloom stage 3; its RGB channels tint that stage's Gaussian blur contribution.
   * @type {Float32Array}
   */
  @type.color
  @meta.ui({
    group: "Bloom"
  })
  bloomStepTint3 = vec4.fromValues(0.1176, 0.1176, 0.1176, 0.1176);

  /**
   * Includes this volume's bloomStepTint4 setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Bloom"
  })
  bloomStepTint4Enabled = false;

  /**
   * Four-component color weight for bloom stage 4; its RGB channels tint that stage's Gaussian blur contribution.
   * @type {Float32Array}
   */
  @type.color
  @meta.ui({
    group: "Bloom"
  })
  bloomStepTint4 = vec4.fromValues(0.066, 0.066, 0.066, 0.066);

  /**
   * Includes this volume's bloomStepTint5 setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Bloom"
  })
  bloomStepTint5Enabled = false;

  /**
   * Four-component color weight for bloom stage 5; its RGB channels tint that stage's Gaussian blur contribution.
   * @type {Float32Array}
   */
  @type.color
  @meta.ui({
    group: "Bloom"
  })
  bloomStepTint5 = vec4.fromValues(0.066, 0.066, 0.066, 0.066);

  /**
   * Includes this volume's bloomStepTint6 setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Bloom"
  })
  bloomStepTint6Enabled = false;

  /**
   * Four-component color weight for bloom stage 6; its RGB channels tint that stage's Gaussian blur contribution.
   * @type {Float32Array}
   */
  @type.color
  @meta.ui({
    group: "Bloom"
  })
  bloomStepTint6 = vec4.fromValues(0.061, 0.061, 0.061, 0.061);

  /**
   * Includes this volume's grimeIntensity setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Grime"
  })
  grimeIntensityEnabled = false;

  /**
   * Weight of the lens-grime texture in the bloom effect.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Grime",
    min: 0,
    max: 1
  })
  grimeIntensity = 0;

  /**
   * Includes this volume's grimePath setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Grime"
  })
  grimePathEnabled = false;

  /**
   * Lens-grime texture resource path, selected from the strongest weighted contributor rather than interpolated.
   * @type {string}
   */
  @type.path("TriTextureRes")
  @meta.ui({
    group: "Grime"
  })
  grimePath = "";

  /**
   * Includes this volume's exposureAdjustment setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Exposure"
  })
  exposureAdjustmentEnabled = false;

  /**
   * Manual exposure compensation in stops; the renderer converts it to a power-of-two multiplier.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Exposure"
  })
  exposureAdjustment = 0;

  /**
   * Includes this volume's filmGrainIntensity setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Film Grain"
  })
  filmGrainIntensityEnabled = false;

  /**
   * Blend strength of the film-grain effect in the output image.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Film Grain",
    min: 0,
    max: 1
  })
  filmGrainIntensity = 0;

  /**
   * Includes this volume's filmGrainSize setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Film Grain"
  })
  filmGrainSizeEnabled = false;

  /**
   * Grain size in pixels, sent as GrainSize; also affects the reciprocal grain-edge parameter.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Film Grain"
  })
  filmGrainSize = 0;

  /**
   * Includes this volume's filmGrainDensity setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Film Grain"
  })
  filmGrainDensityEnabled = false;

  /**
   * Noise coverage control; the renderer sends one minus this value as GrainThreshold.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Film Grain"
  })
  filmGrainDensity = 0;

  /**
   * Includes this volume's filmGrainContrast setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Film Grain"
  })
  filmGrainContrastEnabled = false;

  /**
   * Grain-edge contrast control; the renderer sends 1 / (contrast * grain size) as GrainEdge.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Film Grain"
  })
  filmGrainContrast = 0;

  /**
   * Includes this volume's filmGrainBrightnessModifier setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Film Grain"
  })
  filmGrainBrightnessModifierEnabled = false;

  /**
   * Controls grain in bright pixels: negative reduces noise intensity and positive increases it.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Film Grain"
  })
  filmGrainBrightnessModifier = 0;

  /**
   * Includes this volume's filmGrainColored setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Film Grain"
  })
  filmGrainColoredEnabled = false;

  /**
   * Selects colored rather than monochrome grain; blending chooses the strongest weighted contributor.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Film Grain"
  })
  filmGrainColored = false;

  /**
   * Includes this volume's filmGrainColorAmount setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Film Grain"
  })
  filmGrainColorAmountEnabled = false;

  /**
   * Amount of color variation supplied to the colored-grain shader.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Film Grain",
    min: 0,
    max: 1
  })
  filmGrainColorAmount = 0;

  /**
   * Includes this volume's saturation setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Saturation"
  })
  saturationEnabled = false;

  /**
   * Signed adjustment for the separate desaturation effect: negative desaturates and positive increases saturation.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Saturation",
    min: -1,
    max: 1
  })
  saturation = 0;

  /**
   * Includes this volume's fadeIntensity setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Fade"
  })
  fadeIntensityEnabled = false;

  /**
   * Blend amount for fading the image toward fadeColor.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Fade",
    min: 0,
    max: 1
  })
  fadeIntensity = 0;

  /**
   * Includes this volume's fadeColor setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Fade"
  })
  fadeColorEnabled = false;

  /**
   * RGBA target color supplied to the fade effect.
   * @type {Float32Array}
   */
  @type.color
  @meta.ui({
    group: "Fade"
  })
  fadeColor = vec4.fromValues(0, 0, 0, 1);

  /**
   * Includes this volume's lutIntensity setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Lut"
  })
  lutIntensityEnabled = false;

  /**
   * Influence of color grading through the blended lookup tables.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Lut",
    min: 0,
    max: 1
  })
  lutIntensity = 0;

  /**
   * Includes this volume's lutPath setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Lut"
  })
  lutPathEnabled = false;

  /**
   * Color lookup-table resource path; accumulation retains and weights up to four paths rather than interpolating strings.
   * @type {string}
   */
  @type.path("TriTextureRes")
  @meta.ui({
    group: "Lut"
  })
  lutPath = "";

  /**
   * Includes this volume's vignetteIntensity setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Vignette"
  })
  vignetteIntensityEnabled = false;

  /**
   * Additive vignette intensity, supplied separately from opacity to the shader.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Vignette",
    min: 0,
    max: 1
  })
  vignetteIntensity = 0;

  /**
   * Includes this volume's vignetteOpacity setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Vignette"
  })
  vignetteOpacityEnabled = false;

  /**
   * Opacity component sent with intensity to the vignette shader.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Vignette",
    min: 0,
    max: 1
  })
  vignetteOpacity = 0;

  /**
   * Includes this volume's vignetteColor setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Vignette"
  })
  vignetteColorEnabled = false;

  /**
   * RGBA tint supplied to the vignette shader.
   * @type {Float32Array}
   */
  @type.color
  @meta.ui({
    group: "Vignette"
  })
  vignetteColor = vec4.fromValues(1, 1, 1, 1);

  /**
   * Includes this volume's vignetteDetail1Size setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Vignette"
  })
  vignetteDetail1SizeEnabled = false;

  /**
   * Two-component size of the first vignette detail layer in pixels, passed directly to the shader.
   * @type {Float32Array}
   */
  @type.vec2
  @meta.ui({
    group: "Vignette"
  })
  vignetteDetail1Size = vec2.fromValues(16, 16);

  /**
   * Includes this volume's vignetteDetail1Scroll setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Vignette"
  })
  vignetteDetail1ScrollEnabled = false;

  /**
   * Two-component scrolling control for the first vignette detail layer; shader-domain values with no physical units specified here.
   * @type {Float32Array}
   */
  @type.vec2
  @meta.ui({
    group: "Vignette"
  })
  vignetteDetail1Scroll = vec2.create();

  /**
   * Includes this volume's vignetteDetail2Size setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Vignette"
  })
  vignetteDetail2SizeEnabled = false;

  /**
   * Two-component size of the second vignette detail layer in pixels, passed directly to the shader.
   * @type {Float32Array}
   */
  @type.vec2
  @meta.ui({
    group: "Vignette"
  })
  vignetteDetail2Size = vec2.fromValues(16, 16);

  /**
   * Includes this volume's vignetteDetail2Scroll setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Vignette"
  })
  vignetteDetail2ScrollEnabled = false;

  /**
   * Two-component scrolling control for the second vignette detail layer; shader-domain values with no physical units specified here.
   * @type {Float32Array}
   */
  @type.vec2
  @meta.ui({
    group: "Vignette"
  })
  vignetteDetail2Scroll = vec2.create();

  /**
   * Includes this volume's vignetteShapePath setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Vignette"
  })
  vignetteShapePathEnabled = false;

  /**
   * Vignette shape texture resource path, chosen by greatest contribution weight rather than interpolation.
   * @type {string}
   */
  @type.path("TriTextureRes")
  @meta.ui({
    group: "Vignette"
  })
  vignetteShapePath = "";

  /**
   * Includes this volume's vignetteDetailPath setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Vignette"
  })
  vignetteDetailPathEnabled = false;

  /**
   * Vignette detail texture resource path, chosen by greatest contribution weight rather than interpolation.
   * @type {string}
   */
  @type.path("TriTextureRes")
  @meta.ui({
    group: "Vignette"
  })
  vignetteDetailPath = "";

  /**
   * Includes this volume's vignetteSineFrequency setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Vignette"
  })
  vignetteSineFrequencyEnabled = false;

  /**
   * Frequency control for vignette sine modulation, sent directly to the shader; no hertz conversion is specified here.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Vignette"
  })
  vignetteSineFrequency = 0;

  /**
   * Includes this volume's vignetteMinSineFrequency setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Vignette"
  })
  vignetteMinSineFrequencyEnabled = false;

  /**
   * Lower sine-modulation range endpoint, mapped to sineMinimum despite this field name; not a second frequency.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Vignette"
  })
  vignetteMinSineFrequency = 0;

  /**
   * Includes this volume's vignetteMaxSineFrequency setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Vignette"
  })
  vignetteMaxSineFrequencyEnabled = false;

  /**
   * Upper sine-modulation range endpoint, mapped to sineMaximum despite this field name; not a second frequency.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Vignette"
  })
  vignetteMaxSineFrequency = 0;

  /**
   * Includes this volume's depthOfFieldScale setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Depth Of Field"
  })
  depthOfFieldScaleEnabled = false;

  /**
   * Blur-strength scale supplied with focal distance and focal length to the circle-of-confusion pass.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Depth Of Field",
    min: 0,
    max: 25
  })
  depthOfFieldScale = 0;

  /**
   * Includes this volume's depthOfFieldFocalDistance setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Depth Of Field"
  })
  depthOfFieldFocalDistanceEnabled = false;

  /**
   * Distance of the focus plane supplied to the circle-of-confusion shader; uses its scene-depth convention, with no unit conversion here.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Depth Of Field"
  })
  depthOfFieldFocalDistance = 0;

  /**
   * Includes this volume's depthOfFieldFocalLength setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Depth Of Field"
  })
  depthOfFieldFocalLengthEnabled = false;

  /**
   * Distance from the focal plane at which an object becomes fully out of focus; scene-distance units are not specified here.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Depth Of Field"
  })
  depthOfFieldFocalLength = 0;

  /**
   * Includes this volume's depthOfFieldShape setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Depth Of Field"
  })
  depthOfFieldShapeEnabled = false;

  /**
   * Bokeh Shape enum selecting the blur kernel; the strongest contributor wins instead of averaging enum values.
   * @type {number}
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/PostProcess/Tr2PostProcessAttributes_Blue.cpp:107); chooser BokehShapeChooser (trinity/trinity/PostProcess/Effects/Tr2PPDepthOfFieldEffect_Blue.cpp:10).
   */
  @type.int32
  @type.enum("trinity.Tr2Bokeh.Shape")
  @meta.ui({
    group: "Depth Of Field"
  })
  depthOfFieldShape = 0;

  /**
   * Includes this volume's whiteTemperature setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Color Correction"
  })
  whiteTemperatureEnabled = false;

  /**
   * White-balance color temperature in kelvin for the color-correction effect.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Color Correction",
    min: 3000,
    max: 15000
  })
  whiteTemperature = 6500;

  /**
   * Includes this volume's whiteTint setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Color Correction"
  })
  whiteTintEnabled = false;

  /**
   * White-balance tint adjustment paired with temperature; native authoring range is -1 to 1.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Color Correction",
    min: -1,
    max: 1
  })
  whiteTint = 0;

  /**
   * Includes this volume's colorSaturation setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Color Correction"
  })
  colorSaturationEnabled = false;

  /**
   * Color-grading saturation multiplier, distinct from the separate signed desaturation adjustment.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Color Correction",
    min: 0,
    max: 2
  })
  colorSaturation = 1;

  /**
   * Includes this volume's colorContrast setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Color Correction"
  })
  colorContrastEnabled = false;

  /**
   * Color-grading contrast control passed to the correction effect; one is the neutral default.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Color Correction",
    min: 0,
    max: 2
  })
  colorContrast = 1;

  /**
   * Includes this volume's colorGamma setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Color Correction"
  })
  colorGammaEnabled = false;

  /**
   * Color-grading gamma control passed to the correction effect; one is the neutral default.
   * @type {number}
   */
  @type.float32
  @meta.ui({
    group: "Color Correction",
    min: 0,
    max: 2
  })
  colorGamma = 1;

  /**
   * Includes this volume's colorGain setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Color Correction"
  })
  colorGainEnabled = false;

  /**
   * Three-channel RGB gain for color grading, with a neutral value of one per channel.
   * @type {Float32Array}
   */
  @type.vec3
  @meta.ui({
    group: "Color Correction",
    min: 0,
    max: 2
  })
  colorGain = vec3.fromValues(1, 1, 1);

  /**
   * Includes this volume's colorOffset setting in priority-weighted accumulation; false excludes its value and intensity from that attribute's blend.
   * @type {boolean}
   */
  @type.boolean
  @meta.ui({
    group: "Color Correction"
  })
  colorOffsetEnabled = false;

  /**
   * Three-channel RGB offset for color grading, with a neutral value of zero per channel.
   * @type {Float32Array}
   */
  @type.vec3
  @meta.ui({
    group: "Color Correction",
    min: 0,
    max: 2
  })
  colorOffset = vec3.create();

  /**
   * genericEffects (PTr2PPGenericEffectVector) [READ, PERSIST]: this volume's generic post-processing effects.
   * Carbon: Tr2PostProcessAttributes.h:109; PARENTLOCK (Tr2PostProcessAttributes.cpp:52); MAP_ATTRIBUTE
   * (Tr2PostProcessAttributes_Blue.cpp:114). Reset and FromPostProcess leave it as it is, as Carbon's do.
   * @type {BlueList<Tr2PPGenericEffect>}
   */
  @type.list("Tr2PPGenericEffect")
  genericEffects = new BlueList();

  /**
   * Reserved runtime LUT-priority scratch set, cleared by Reset. Native stores weight/path pairs; the current JS merge instead uses local records and does not populate this set.
   * @type {Set<unknown>}
   * @carbon
   */
  prioritizedLuts = new Set();

  /**
   * Includes this volume in strongest-contributor selection for foreground blur; runtime-only and not Blue-persisted.
   * @type {boolean}
   */
  depthOfFieldForegroundBlurNeededEnabled = false;

  /**
   * Requests foreground depth-of-field blur on the merged effect; selected by contribution weight, not numerically interpolated.
   * @type {boolean}
   * @carbon
   */
  depthOfFieldForegroundBlurNeeded = false;

  /**
   * Restores every attribute to its default and clears its enable flag, then
   * deliberately re-enables the colour-correction attributes so entering a
   * volume does not interpolate white balance and grading up from zero.
   *
   * @implemented
   * @carbon
   */
  Reset()
  {
    this.intensity = 0;
    this.priority = Tr2PostProcessAttributes.MEDIUM_PRIORITY;
    const names = Tr2PostProcessAttributes.AttributeNames, enabledNames = Tr2PostProcessAttributes.EnabledNames;
    const defaults = Tr2PostProcessAttributes.DefaultValues;
    for (let index = 0; index < names.length; index++)
    {
      // Carbon assigns each member by value (Tr2PostProcessAttributes.cpp:298-363): a vector member, which Reset and
      // CopyValue only ever give the instance's own array, is refilled.
      const name = names[index], value = defaults[name];
      if (ArrayBuffer.isView(value)) this[name].set(value);
      else this[name] = value;
      this[enabledNames[index]] = false;
    }
    this.prioritizedLuts.clear();

    // Carbon intentionally enables these on Reset to avoid interpolating color
    // correction from zero while entering a post-process volume.
    this.whiteTemperatureEnabled = true;
    this.whiteTintEnabled = true;
    this.colorSaturationEnabled = true;
    this.colorContrastEnabled = true;
    this.colorGammaEnabled = true;
    this.colorGainEnabled = true;
    this.colorOffsetEnabled = true;
  }

  /**
   * Retains JavaScript optional getter calls, coercion handling and
   * alternate bloom arrays for non-native graph shapes. These non-update
   * adapters leave the established extraction algorithm unchanged.
   * Captures an authored post-process graph as an attribute set, enabling only the attributes whose source effect passed its own availability gate; the LUT slot is taken from the highest-sorted available LUT.
   *
   * @adapted Ours: also carries the depth-of-field layers member and, behind its setting, the foreground blur flag
   *   (CE-230); intensity, priority and the desaturate intensity are coerced with Number(), priority also with | 0,
   *   which Carbon does not do.
   * @param {object} postProcess source graph, read through its Get*IfAvailable accessors; null leaves a reset attribute set
   * @param {number} priority the priority band this volume competes in
   * @param {number} intensity this volume's weight within its band
   * @carbon
   */
  FromPostProcess(postProcess, priority, intensity)
  {
    this.Reset();
    this.intensity = Number(intensity);
    this.priority = Number(priority) | 0;
    if (!postProcess) return;

    const set = (name, value) => Tr2PostProcessAttributes.CopyValue(this, name, value, true);
    const signalLoss = postProcess.GetSignalLossIfAvailable();
    if (signalLoss) set("signalLossIntensity", signalLoss.strength);

    const bloom = postProcess.GetBloomIfAvailable();
    if (bloom)
    {
      set("bloomBrightness", bloom.brightness);
      set("bloomLuminanceScale", bloom.luminanceScale);
      set("bloomLuminanceThreshold", bloom.luminanceThreshold);
      set("grimeIntensity", bloom.grimeWeight);
      set("grimePath", bloom.grimePath);
      set("bloomSizeScale", bloom.sizeScale);
      set("bloomDirectionalWeight", bloom.directionalWeight);
      for (let index = 1; index <= 6; index++)
      {
        set(`bloomStepSize${index}`, bloom[`step${index}Size`]);
        set(`bloomStepTint${index}`, bloom[`step${index}Tint`]);
      }
    }

    const filmGrain = postProcess.GetFilmGrainIfAvailable();
    if (filmGrain)
    {
      set("filmGrainIntensity", filmGrain.intensity);
      set("filmGrainSize", filmGrain.grainSize);
      set("filmGrainDensity", filmGrain.grainDensity);
      set("filmGrainContrast", filmGrain.grainContrast);
      set("filmGrainBrightnessModifier", filmGrain.brightnessModifier);
      set("filmGrainColored", filmGrain.colored);
      set("filmGrainColorAmount", filmGrain.colorAmount);
    }

    const desaturate = postProcess.GetDesaturateIfAvailable();
    if (desaturate) set("saturation", Number(desaturate.intensity) - 1);

    const fade = postProcess.GetFadeIfAvailable();
    if (fade)
    {
      set("fadeIntensity", fade.intensity);
      set("fadeColor", fade.color);
    }

    const vignette = postProcess.GetVignetteIfAvailable();
    if (vignette)
    {
      set("vignetteIntensity", vignette.intensity);
      set("vignetteOpacity", vignette.opacity);
      set("vignetteColor", vignette.color);
      set("vignetteDetail1Size", vignette.detail1Size);
      set("vignetteDetail1Scroll", vignette.detail1Scroll);
      set("vignetteDetail2Size", vignette.detail2Size);
      set("vignetteDetail2Scroll", vignette.detail2Scroll);
      set("vignetteShapePath", vignette.shapePath);
      set("vignetteDetailPath", vignette.detailPath);
      set("vignetteSineFrequency", vignette.sineFrequency);
      set("vignetteMinSineFrequency", vignette.sineMinimum);
      set("vignetteMaxSineFrequency", vignette.sineMaximum);
    }

    const depthOfField = postProcess.GetDepthOfFieldIfAvailable();
    if (depthOfField)
    {
      set("depthOfFieldScale", depthOfField.scale);
      set("depthOfFieldFocalDistance", depthOfField.focalDistance);
      set("depthOfFieldFocalLength", depthOfField.focalLength);
      set("depthOfFieldShape", depthOfField.bokehShape);
    }

    // CE-230, a declared divergence under postprocessDofCarryForegroundBlur:
    // Carbon's Set (cpp:438-444) never copies m_foregroundBlurNeeded, nor does
    // its Reset clear the attribute (cpp:346-349), so on, it is carried and cleared here.
    if (Tr2PPDepthOfFieldEffect.postprocessDofCarryForegroundBlur)
    {
      if (depthOfField) set("depthOfFieldForegroundBlurNeeded", depthOfField.foregroundBlurNeeded);
      else
      {
        this.depthOfFieldForegroundBlurNeeded = false;
        this.depthOfFieldForegroundBlurNeededEnabled = false;
      }
    }

    const luts = postProcess.GetAvilableSortedLuts([]);
    if (luts.length)
    {
      set("lutIntensity", luts[0].influence);
      set("lutPath", luts[0].path);
    }

    const colorCorrection = postProcess.GetColorCorrectionIfAvailable();
    if (colorCorrection)
    {
      set("whiteTemperature", colorCorrection.whiteTemperature);
      set("whiteTint", colorCorrection.whiteTint);
      set("colorSaturation", colorCorrection.colorSaturation);
      set("colorContrast", colorCorrection.colorContrast);
      set("colorGamma", colorCorrection.colorGamma);
      set("colorGain", colorCorrection.colorGain);
      set("colorOffset", colorCorrection.colorOffset);
    }
  }

  /**
   * Native priority enum values used to group and order volume contributions.
   * @type {Object<string, number>}
   */
  static Priority = Priority;

  /**
   * Legacy generated attribute-kind enum; its entries do not form a one-to-one index of the current AttributeNames list.
   * @type {Object<string, number>}
   */
  static AttributeType = AttributeType;

  /**
   * Lowest contribution band, used for scene defaults after higher-priority volumes.
   * @type {number}
   */
  static SCENE_DEFAULT_PRIORITY = 0;

  /**
   * Low-priority contribution band above scene defaults.
   * @type {number}
   */
  static LOW_PRIORITY = 1;

  /**
   * Default volume contribution band between low and high priority.
   * @type {number}
   */
  static MEDIUM_PRIORITY = 2;

  /**
   * High-priority contribution band below the UI band.
   * @type {number}
   */
  static HIGH_PRIORITY = 3;

  /**
   * Highest contribution band, reserved for UI post-processing overrides.
   * @type {number}
   */
  static UI_PRIORITY = 4;

  /**
   * Number of supported priority bands, excluding this count sentinel.
   * @type {number}
   */
  static PRIORITY_COUNT = 5;

  /**
   * Ordered names traversed when resetting, extracting and merging the paired value/enable attributes.
   * @type {ReadonlyArray<string>}
   */
  static AttributeNames = Object.freeze([
    "signalLossIntensity",
    "bloomBrightness", "bloomLuminanceThreshold", "bloomLuminanceScale", "bloomSizeScale", "bloomDirectionalWeight",
    "bloomStepSize1", "bloomStepSize2", "bloomStepSize3", "bloomStepSize4", "bloomStepSize5", "bloomStepSize6",
    "bloomStepTint1", "bloomStepTint2", "bloomStepTint3", "bloomStepTint4", "bloomStepTint5", "bloomStepTint6",
    "grimeIntensity", "grimePath", "exposureAdjustment",
    "filmGrainIntensity", "filmGrainSize", "filmGrainDensity", "filmGrainContrast", "filmGrainBrightnessModifier", "filmGrainColored", "filmGrainColorAmount",
    "saturation", "fadeIntensity", "fadeColor", "lutIntensity", "lutPath",
    "vignetteIntensity", "vignetteOpacity", "vignetteColor", "vignetteDetail1Size", "vignetteDetail1Scroll", "vignetteDetail2Size", "vignetteDetail2Scroll",
    "vignetteShapePath", "vignetteDetailPath", "vignetteSineFrequency", "vignetteMinSineFrequency", "vignetteMaxSineFrequency",
    "depthOfFieldScale", "depthOfFieldFocalDistance", "depthOfFieldFocalLength", "depthOfFieldShape",
    "whiteTemperature", "whiteTint", "colorSaturation", "colorContrast", "colorGamma", "colorGain", "colorOffset"
  ]);

  /**
   * Each attribute's enable flag, `<name>Enabled`, at its index in `AttributeNames`: Reset runs every frame, so the
   * names are made once.
   * @type {ReadonlyArray<string>}
   */
  static EnabledNames = Object.freeze(Tr2PostProcessAttributes.AttributeNames.map(name => `${name}Enabled`));

  /**
   * Defaults copied by Reset and used to select zero-value types; the object is frozen but its vector buffers remain mutable.
   * @type {Readonly<Object<string, number|boolean|string|Float32Array>>}
   */
  static DefaultValues = Object.freeze({
    signalLossIntensity: 0,
    bloomBrightness: 0,
    bloomLuminanceThreshold: 0,
    bloomLuminanceScale: 0,
    bloomSizeScale: 4,
    bloomDirectionalWeight: 0,
    bloomStepSize1: 0.3,
    bloomStepSize2: 1,
    bloomStepSize3: 2,
    bloomStepSize4: 10,
    bloomStepSize5: 30,
    bloomStepSize6: 64,
    bloomStepTint1: vec4.fromValues(0.3465, 0.3465, 0.3465, 0.3465),
    bloomStepTint2: vec4.fromValues(0.138, 0.138, 0.138, 0.138),
    bloomStepTint3: vec4.fromValues(0.1176, 0.1176, 0.1176, 0.1176),
    bloomStepTint4: vec4.fromValues(0.066, 0.066, 0.066, 0.066),
    bloomStepTint5: vec4.fromValues(0.066, 0.066, 0.066, 0.066),
    bloomStepTint6: vec4.fromValues(0.061, 0.061, 0.061, 0.061),
    grimeIntensity: 0,
    grimePath: "",
    exposureAdjustment: 0,
    filmGrainIntensity: 0,
    filmGrainSize: 0,
    filmGrainDensity: 0,
    filmGrainContrast: 0,
    filmGrainBrightnessModifier: 0,
    filmGrainColored: false,
    filmGrainColorAmount: 0,
    saturation: 0,
    fadeIntensity: 0,
    fadeColor: vec4.fromValues(0, 0, 0, 1),
    lutIntensity: 0,
    lutPath: "",
    vignetteIntensity: 0,
    vignetteOpacity: 0,
    vignetteColor: vec4.fromValues(1, 1, 1, 1),
    vignetteDetail1Size: vec2.fromValues(16, 16),
    vignetteDetail1Scroll: vec2.create(),
    vignetteDetail2Size: vec2.fromValues(16, 16),
    vignetteDetail2Scroll: vec2.create(),
    vignetteShapePath: "",
    vignetteDetailPath: "",
    vignetteSineFrequency: 0,
    vignetteMinSineFrequency: 0,
    vignetteMaxSineFrequency: 0,
    depthOfFieldScale: 0,
    depthOfFieldFocalDistance: 0,
    depthOfFieldFocalLength: 0,
    depthOfFieldShape: 0,
    depthOfFieldForegroundBlurNeeded: false,
    whiteTemperature: 6500,
    whiteTint: 0,
    colorSaturation: 1,
    colorContrast: 1,
    colorGamma: 1,
    colorGain: vec3.fromValues(1, 1, 1),
    colorOffset: vec3.create()
  });

  /**
   * Names whose values are selected by strongest contribution instead of summed; Object.freeze does not prevent Set membership changes.
   * @type {Set<string>}
   */
  static MaxWeightAttributes = Object.freeze(new Set([
    "grimePath", "filmGrainColored", "vignetteShapePath", "vignetteDetailPath", "depthOfFieldShape", "depthOfFieldForegroundBlurNeeded"
  ]));

  /**
   * Copies typed-array attribute values so callers never alias a shared default;
   * scalars, strings and booleans pass through unchanged.
   *
   * @param {*} value The attribute value.
   * @returns {*} A copy of a typed array, or the value itself.
   */
  static CloneValue(value)
  {
    return ArrayBuffer.isView(value) ? new value.constructor(value) : value;
  }

  /**
   * Writes an attribute value and its matching `<name>Enabled` flag together,
   * cloning the value first.
   *
   * @param {object} target The record to write.
   * @param {string} name The attribute name.
   * @param {*} value The attribute value.
   * @param {boolean} [enabled=true] The value written to `<name>Enabled`.
   */
  static CopyValue(target, name, value, enabled = true)
  {
    target[name] = Tr2PostProcessAttributes.CloneValue(value);
    target[`${name}Enabled`] = enabled;
  }

  /**
   * Accumulates value * weight into an accumulator, allocating a Float32Array on first use for vector attributes and adding numerically otherwise.
   * @param {*} result accumulator so far, or null to start a new one
   * @param {*} value The source value: a number, or an array or typed array for a vector.
   * @param {number} weight The source's weight.
   * @returns {*} the accumulator, which for vectors is the same array on later calls
   */
  static AddWeighted(result, value, weight)
  {
    if (ArrayBuffer.isView(value) || Array.isArray(value))
    {
      if (!result) result = new Float32Array(value.length);
      for (let index = 0; index < value.length; index++) result[index] += Number(value[index]) * weight;
      return result;
    }
    return Number(result ?? 0) + Number(value ?? 0) * weight;
  }

  /**
   * Returns the neutral starting value for an attribute, typed from its default:
   * a zeroed Float32Array, an empty string, false, or 0.
   *
   * @param {string} name The attribute name, looked up in DefaultValues.
   * @returns {Float32Array|string|boolean|number} The neutral value.
   */
  static ZeroValue(name)
  {
    const value = Tr2PostProcessAttributes.DefaultValues[name];
    if (ArrayBuffer.isView(value)) return new Float32Array(value.length);
    if (typeof value === "string") return "";
    if (typeof value === "boolean") return false;
    return 0;
  }

  /**
   * Creates the observer the accumulation passes report into, recording per
   * attribute which sources influenced it, at what weight, and the value that
   * came out; GetDict returns that record keyed by attribute name.
   *
   * @returns {object} The observer, with BeginAttribute, Influence, EndAttribute and GetDict.
   */
  static CreateDebugObserver()
  {
    const records = {};
    let current = null;
    return {
      BeginAttribute(name)
      {
        current = { name, influencers: [] };
        records[name] = current;
      },
      Influence(attributes, weight)
      {
        current.influencers.push({ attributes, weight });
      },
      EndAttribute(value)
      {
        if (current) current.value = Tr2PostProcessAttributes.CloneDebugValue(value);
        current = null;
      },
      GetDict()
      {
        return records;
      }
    };
  }

  /**
   * Snapshots a value into the debug record so later mutation of the accumulator
   * cannot rewrite what was reported.
   *
   * @param {*} value The value to record.
   * @returns {*} A copy of a typed array, an array of shallow-copied items, or the value itself.
   */
  static CloneDebugValue(value)
  {
    if (ArrayBuffer.isView(value)) return new value.constructor(value);
    if (Array.isArray(value)) return value.map(item => ({ ...item }));
    return value;
  }

  /**
   * Opens the debug record for one attribute; a null observer makes this a
   * no-op, which is the normal non-debug path.
   * Source: trinity/trinity/PriorityBlend.h:293-295
   * Custom: this JavaScript helper dispatches the native template observer call.
   *
   * @param {?object} observer The debug observer, or null.
   * @param {string} name The attribute name.
   */
  static BeginDebug(observer, name)
  {
    if (observer) observer.BeginAttribute(name);
  }

  /**
   * Records that one source contributed to the open attribute at the given
   * weight.
   * Source: trinity/trinity/PriorityBlend.h:330-332
   * Custom: this JavaScript helper dispatches the native template observer call.
   *
   * @param {?object} observer The debug observer, or null.
   * @param {object} source The contributing source.
   * @param {number} weight The source's weight.
   */
  static DebugInfluence(observer, source, weight)
  {
    if (observer) observer.Influence(source, weight);
  }

  /**
   * Closes the open attribute's debug record with the value the accumulation
   * produced.
   * Source: trinity/trinity/PriorityBlend.h:257-260,344-346
   * Custom: this JavaScript helper passes values without native Python wrapping.
   *
   * @param {?object} observer The debug observer, or null.
   * @param {*} value The accumulated value.
   */
  static EndDebug(observer, value)
  {
    if (observer) observer.EndAttribute(value);
  }

  /**
   * Blends one attribute across the sources band by band: within a band the enabled sources' intensities are normalized against the weight still unspent, and the results are either summed or, for max-weight attributes, resolved to the single highest-weighted value. Bands stop contributing once the remaining weight is used up.
   *
   * @adapted dynamic member names, JavaScript arrays, numeric coercion and optional observers stand in for the native PriorityBlend templates.
   * @param {string} name The attribute name; `<name>Enabled` on each source gates its contribution.
   * @param {Array} sources must already be ordered by priority - runs of equal priority are treated as one band
   * @param {boolean} [maxWeight] pick-one rather than sum; defaults to whether the attribute is in MaxWeightAttributes, which covers paths, enums and booleans that cannot be interpolated
   * @param {?object} [observer=null] The debug observer, or null.
   * @returns {*} a value of its own, never an alias of a source
   */
  static Accumulate(name, sources, maxWeight = Tr2PostProcessAttributes.MaxWeightAttributes.has(name), observer = null)
  {
    const enabled = `${name}Enabled`;
    let remainingWeight = 1;
    let result = null;
    let bestWeight = 0;
    Tr2PostProcessAttributes.BeginDebug(observer, name);

    for (let first = 0; first < sources.length;)
    {
      let last = first + 1;
      while (last < sources.length && sources[last].priority === sources[first].priority) last++;

      let totalPriorityIntensity = 0;
      for (let index = first; index < last; index++)
      {
        if (sources[index][enabled]) totalPriorityIntensity += Number(sources[index].intensity);
      }
      if (totalPriorityIntensity !== 0)
      {
        const normalization = remainingWeight / Math.max(totalPriorityIntensity, 1);
        for (let index = first; index < last; index++)
        {
          const source = sources[index];
          if (!source[enabled]) continue;
          const weight = Number(source.intensity) * normalization;
          if (maxWeight)
          {
            if (weight > bestWeight)
            {
              bestWeight = weight;
              result = source[name];
            }
          }
          else
          {
            result = Tr2PostProcessAttributes.AddWeighted(result, source[name], weight);
          }
          Tr2PostProcessAttributes.DebugInfluence(observer, source, weight);
        }
        remainingWeight -= totalPriorityIntensity;
        if (remainingWeight <= 0) break;
      }
      first = last;
    }
    // A sum is already its own array; a picked value is a source's, so it is copied.
    const finalValue = result === null ? Tr2PostProcessAttributes.ZeroValue(name) : maxWeight ? Tr2PostProcessAttributes.CloneValue(result) : result;
    Tr2PostProcessAttributes.EndDebug(observer, finalValue);
    return finalValue;
  }

  /**
   * Blends LUT paths over the same priority bands as Accumulate, but keeps up to four distinct paths instead of one, merging repeats and ranking by weight.
   * Adapts the native PriorityBlend LUT accumulator to JavaScript value records
   * and the existing optional debug-observer interface.
   *
   * @adapted no templates: PriorityBlend's Accumulate with MaxNWeightsAccumulator<BlueSharedString, 4> is written out
   *   for LUT paths; returns the first count slots where Carbon returns four slots and a count; Array.sort is stable
   *   where std::sort leaves equal weights in no set order; each source's intensity is coerced with Number(), which
   *   Carbon does not do.
   * @param {Array} sources The sources, ordered by priority; runs of equal priority are one band.
   * @param {?object} [observer=null] The debug observer, or null.
   * @returns {Array<{value: string, weight: number}>} the kept paths, weights renormalized to sum to 1
   */
  static AccumulateLuts(sources, observer = null)
  {
    let remainingWeight = 1;
    // MaxNWeightsAccumulator<BlueSharedString, 4> (PriorityBlend.h:89-167): four slots, empty paths of weight 0,
    // and a count.
    const values = [ { value: "", weight: 0 }, { value: "", weight: 0 }, { value: "", weight: 0 }, { value: "", weight: 0 } ];
    let count = 0;
    Tr2PostProcessAttributes.BeginDebug(observer, "lutPath");
    for (let first = 0; first < sources.length;)
    {
      let last = first + 1;
      while (last < sources.length && sources[last].priority === sources[first].priority) last++;
      let totalPriorityIntensity = 0;
      for (let index = first; index < last; index++)
      {
        if (sources[index].lutPathEnabled) totalPriorityIntensity += Number(sources[index].intensity);
      }
      if (totalPriorityIntensity !== 0)
      {
        const normalization = remainingWeight / Math.max(totalPriorityIntensity, 1);
        for (let index = first; index < last; index++)
        {
          const source = sources[index];
          if (!source.lutPathEnabled) continue;
          const weight = Number(source.intensity) * normalization;
          let existing = -1;
          for (let i = 0; i < count; i++)
          {
            if (values[i].value === source.lutPath)
            {
              existing = i;
              break;
            }
          }
          if (existing !== -1)
          {
            values[existing].weight += weight;
          }
          else if (count < 4)
          {
            // Fix (PriorityBlend.h:117-122; Carbon known defect CE-447): Carbon sorts all four slots, the empty ones
            // included, so with a weight of 0 or less an empty slot can sort inside the count and a kept entry past
            // it; here only the filled slots are sorted.
            values[count].value = source.lutPath;
            values[count].weight = weight;
            count++;
            for (let i = count - 1; i > 0 && values[i].weight > values[i - 1].weight; i--)
            {
              const swap = values[i];
              values[i] = values[i - 1];
              values[i - 1] = swap;
            }
          }
          else
          {
            for (let i = 0; i < count; i++)
            {
              if (weight > values[i].weight)
              {
                for (let j = 3; j > i; j--) values[j] = values[j - 1];
                values[i] = { value: source.lutPath, weight };
                break;
              }
            }
          }
          Tr2PostProcessAttributes.DebugInfluence(observer, source, weight);
        }
        remainingWeight -= totalPriorityIntensity;
        if (remainingWeight <= 0) break;
      }
      first = last;
    }
    // GetResult (PriorityBlend.h:147-163): the total takes all four slots; the empty ones hold 0.
    const total = values[0].weight + values[1].weight + values[2].weight + values[3].weight;
    if (total > 0) for (let k = 0; k < values.length; k++)
    {
      const item = values[k];
      item.weight /= total;
    }
    const result = values.slice(0, count);
    Tr2PostProcessAttributes.EndDebug(observer, result);
    return result;
  }

  /**
   * Rebuilds a post-process graph from blended attribute sources: every effect slot and the LUT list are cleared
   * first, then only the effects whose driving attribute blended to a non-zero value are recreated, so a slot left
   * empty means nothing asked for it.
   *
   * @adapted dynamic attribute names and a Map of accumulated values.
   * @param {import("./Tr2PostProcess2.js").Tr2PostProcess2} postProcess The graph rebuilt in place.
   * @param {Array<Tr2PostProcessAttributes>} sources Attribute sets ordered by priority, as Accumulate requires.
   * @param {?object} [debugObserver=null] The observer each accumulation reports into (CreateDebugObserver), or null.
   * @carbon
   */
  static MergeInto(postProcess, sources, debugObserver = null)
  {
    const values = new Map();
    for (let i = 0; i < Tr2PostProcessAttributes.AttributeNames.length; i++)
    {
      const name = Tr2PostProcessAttributes.AttributeNames[i];
      if (name !== "lutPath") values.set(name, Tr2PostProcessAttributes.Accumulate(name, sources, undefined, debugObserver));
    }
    values.set("depthOfFieldForegroundBlurNeeded", Tr2PostProcessAttributes.Accumulate("depthOfFieldForegroundBlurNeeded", sources, true, debugObserver));
    const lutPaths = Tr2PostProcessAttributes.AccumulateLuts(sources, debugObserver);
    const value = name => values.get(name);

    Tr2AccumulatedGenericEffects.accumulateGenericEffects(postProcess, sources);

    postProcess.SetBloom(null);
    postProcess.SetDesaturate(null);
    postProcess.SetFade(null);
    postProcess.SetFilmGrain(null);
    postProcess.SetSignalLoss(null);
    postProcess.SetVignette(null);
    postProcess.SetDepthOfField(null);
    postProcess.SetColorCorrection(null);
    postProcess.ClearLuts();

    const signalLossIntensity = value("signalLossIntensity");
    if (signalLossIntensity > 0)
    {
      const effect = new Tr2PPSignalLossEffect();
      effect.strength = signalLossIntensity;
      postProcess.SetSignalLoss(effect);
    }

    const bloomBrightness = value("bloomBrightness");
    if (bloomBrightness > 0)
    {
      const effect = new Tr2PPBloomEffect();
      effect.brightness = bloomBrightness;
      effect.luminanceThreshold = value("bloomLuminanceThreshold");
      effect.luminanceScale = value("bloomLuminanceScale");
      effect.sizeScale = value("bloomSizeScale");
      effect.directionalWeight = value("bloomDirectionalWeight");
      for (let index = 1; index <= 6; index++)
      {
        effect[`step${index}Size`] = value(`bloomStepSize${index}`);
        effect[`step${index}Tint`] = value(`bloomStepTint${index}`);
      }
      postProcess.SetBloom(effect);
    }

    const grimeIntensity = value("grimeIntensity");
    if (grimeIntensity > 0)
    {
      const effect = postProcess.GetBloomIfAvailable() ?? new Tr2PPBloomEffect();
      effect.grimeWeight = grimeIntensity;
      effect.grimePath = value("grimePath");
      postProcess.SetBloom(effect);
    }

    const filmGrainIntensity = value("filmGrainIntensity");
    if (filmGrainIntensity > 0)
    {
      const effect = new Tr2PPFilmGrainEffect();
      effect.intensity = filmGrainIntensity;
      effect.grainSize = value("filmGrainSize");
      effect.grainDensity = value("filmGrainDensity");
      effect.grainContrast = value("filmGrainContrast");
      effect.brightnessModifier = value("filmGrainBrightnessModifier");
      effect.colored = value("filmGrainColored");
      effect.colorAmount = value("filmGrainColorAmount");
      postProcess.SetFilmGrain(effect);
    }

    const saturation = value("saturation");
    if (saturation !== 0)
    {
      const effect = new Tr2PPDesaturateEffect();
      effect.intensity = saturation + 1;
      postProcess.SetDesaturate(effect);
    }

    const fadeIntensity = value("fadeIntensity");
    if (fadeIntensity > 0)
    {
      const effect = new Tr2PPFadeEffect();
      effect.intensity = fadeIntensity;
      effect.color = value("fadeColor");
      postProcess.SetFade(effect);
    }

    const lutIntensity = value("lutIntensity");
    for (let i = 0; i < lutPaths.length; i++)
    {
      const lut = lutPaths[i];
      const effect = new Tr2PPLutEffect();
      effect.influence = lut.weight * lutIntensity;
      effect.path = lut.value;
      postProcess.AddLut(effect);
    }

    const vignetteIntensity = value("vignetteIntensity");
    if (vignetteIntensity > 0)
    {
      const effect = new Tr2PPVignetteEffect();
      effect.intensity = vignetteIntensity;
      effect.opacity = value("vignetteOpacity");
      effect.color = value("vignetteColor");
      effect.detail1Size = value("vignetteDetail1Size");
      effect.detail1Scroll = value("vignetteDetail1Scroll");
      effect.detail2Size = value("vignetteDetail2Size");
      effect.detail2Scroll = value("vignetteDetail2Scroll");
      effect.shapePath = value("vignetteShapePath");
      effect.detailPath = value("vignetteDetailPath");
      effect.sineFrequency = value("vignetteSineFrequency");
      effect.sineMinimum = value("vignetteMinSineFrequency");
      effect.sineMaximum = value("vignetteMaxSineFrequency");
      postProcess.SetVignette(effect);
    }

    const depthOfFieldScale = value("depthOfFieldScale");
    if (depthOfFieldScale > 0)
    {
      const effect = new Tr2PPDepthOfFieldEffect();
      effect.scale = depthOfFieldScale;
      effect.cocScale = 1;
      effect.focalDistance = value("depthOfFieldFocalDistance");
      effect.focalLength = value("depthOfFieldFocalLength");
      effect.bokehShape = value("depthOfFieldShape");
      effect.foregroundBlurNeeded = value("depthOfFieldForegroundBlurNeeded");
      postProcess.SetDepthOfField(effect);
    }

    postProcess.exposureAdjustment = value("exposureAdjustment");
    const whiteTemperature = value("whiteTemperature");
    if (whiteTemperature > 0)
    {
      const effect = new Tr2PPColorCorrectionEffect();
      effect.whiteTemperature = whiteTemperature;
      effect.whiteTint = value("whiteTint");
      effect.colorSaturation = value("colorSaturation");
      effect.colorContrast = value("colorContrast");
      effect.colorGamma = value("colorGamma");
      effect.colorGain = value("colorGain");
      effect.colorOffset = value("colorOffset");
      postProcess.SetColorCorrection(effect);
    }
  }

  /**
   * Shared bokeh-shape enum from the depth-of-field effect, used by depthOfFieldShape.
   * @type {Object<string, number>}
   */
  static Shape = Tr2PPDepthOfFieldEffect.Shape;

}

// Carbon's chooser lists the priorities highest first and omits PRIORITY_COUNT.


