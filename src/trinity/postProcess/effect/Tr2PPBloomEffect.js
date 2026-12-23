// Source: trinity/trinity/PostProcess/Effects/Tr2PPBloomEffect.h
import { exposure as be } from "#be";
import { vec4 } from "#math/vec4";
import { type } from "#schema";
import { Tr2PPEffect } from "./Tr2PPEffect.js";


/**
 * Six-step bloom parameters: per-step blur size and tint, overall brightness and
 * size scale, luminance thresholding, and the grime texture overlaid on the
 * result.
 */
@be.define({
  name: "Tr2PPBloomEffect",
  // Tr2PPBloomEffect.h:47-48: the C++ base list, in Carbon's order.
  inherit: [ Tr2PPEffect ],
  interfaces: [ Tr2PPEffect ],
  members: [
    [ be.ATTR, "luminanceThreshold", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "luminanceScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "brightness", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "exposureDependency", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "grimeWeight", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "grimePath", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "steps", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "sizeScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "directionalWeight", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "step1Size", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "step2Size", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "step3Size", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "step4Size", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "step5Size", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "step6Size", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "step1Tint", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "step2Tint", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "step3Tint", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "step4Tint", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "step5Tint", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "step6Tint", be.READWRITE | be.PERSIST ]
  ],
  chainTo: Tr2PPEffect
})
export class Tr2PPBloomEffect extends Tr2PPEffect
{

  /** m_directionalWeight (float) [READWRITE, PERSIST] */
  @type.float32
  directionalWeight = 0;


  /** m_steps (int32_t) [READWRITE, NOTIFY] */
  @type.int32
  steps = 6;


  /** m_sizeScale (float) [READWRITE, PERSIST] */
  @type.float32
  sizeScale = 4;


  /** m_stepSizes[0] (float) [READWRITE, PERSIST] */
  @type.float32
  step1Size = 0.3;


  /** m_stepTints[0] (Color) [READWRITE, PERSIST] */
  @type.color
  step1Tint = vec4.fromValues(0.3465, 0.3465, 0.3465, 0.3465);


  /** m_stepSizes[1] (float) [READWRITE, PERSIST] */
  @type.float32
  step2Size = 1;


  /** m_stepTints[1] (Color) [READWRITE, PERSIST] */
  @type.color
  step2Tint = vec4.fromValues(0.138, 0.138, 0.138, 0.138);


  /** m_stepSizes[2] (float) [READWRITE, PERSIST] */
  @type.float32
  step3Size = 2;


  /** m_stepTints[2] (Color) [READWRITE, PERSIST] */
  @type.color
  step3Tint = vec4.fromValues(0.1176, 0.1176, 0.1176, 0.1176);


  /** m_stepSizes[3] (float) [READWRITE, PERSIST] */
  @type.float32
  step4Size = 10;


  /** m_stepTints[3] (Color) [READWRITE, PERSIST] */
  @type.color
  step4Tint = vec4.fromValues(0.066, 0.066, 0.066, 0.066);


  /** m_stepSizes[4] (float) [READWRITE, PERSIST] */
  @type.float32
  step5Size = 30;


  /** m_stepTints[4] (Color) [READWRITE, PERSIST] */
  @type.color
  step5Tint = vec4.fromValues(0.066, 0.066, 0.066, 0.066);


  /** m_stepSizes[5] (float) [READWRITE, PERSIST] */
  @type.float32
  step6Size = 64;


  /** m_stepTints[5] (Color) [READWRITE, PERSIST] */
  @type.color
  step6Tint = vec4.fromValues(0.061, 0.061, 0.061, 0.061);


  /** m_bloomBrightness (float) [READWRITE, PERSIST] */
  @type.float32
  brightness = 0.2;


  /** m_exposureDependency (bool) [READWRITE, PERSIST] */
  @type.boolean
  exposureDependency = false;


  /** m_grimePath (BlueSharedString) [READWRITE, PERSIST] */
  @type.path("TriTextureRes")
  grimePath = "res:/texture/global/black.dds";


  /** m_grimeWeight (float) [READWRITE, PERSIST] */
  @type.float32
  grimeWeight = 0;


  /** m_luminanceScale (float) [READWRITE, PERSIST] */
  @type.float32
  luminanceScale = 0.5;


  /** m_luminanceThreshold (float) [READWRITE, PERSIST] */
  @type.float32
  luminanceThreshold = -1;

  /** `Bloom::MAX_BLOOM_STEPS` (h:9): the step count Carbon's arrays are sized to. */
  static MAX_BLOOM_STEPS = 6;

}
