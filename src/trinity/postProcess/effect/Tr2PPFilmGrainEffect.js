// Source: trinity/trinity/PostProcess/Effects/Tr2PPFilmGrainEffect.h
import { exposure as be } from "#be";
// Promoted to hand-maintained source 2026-07-23 (Carbon-verified property shell; schema postProcess/Tr2PPFilmGrainEffect.json.).
import { meta, type } from "#schema";
import { Tr2PPEffect } from "./Tr2PPEffect.js";

/** Carries the density, size, contrast, color, brightness, and intensity settings for post-process film grain. */
@be.define({
  name: "Tr2PPFilmGrainEffect",
  // Tr2PPFilmGrainEffect.h:10-11: the C++ base list, in Carbon's order.
  inherit: [ Tr2PPEffect ],
  // Tr2PPFilmGrainEffect_Blue.cpp:10-22, in Carbon's order.
  interfaces: [ Tr2PPEffect ],
  members: [
    [ be.ATTR, "colored", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "colorAmount", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "grainSize", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "intensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "grainDensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "grainContrast", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "brightnessModifier", be.READWRITE | be.PERSIST ]
  ],
  chainTo: Tr2PPEffect
})
export class Tr2PPFilmGrainEffect extends Tr2PPEffect
{

  /** m_colorAmount (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Common settings"
  })
  colorAmount = 0.6;

  /** m_grainContrast (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "New technique settings"
  })
  grainContrast = 4;

  /** m_grainDensity (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "New technique settings"
  })
  grainDensity = 0.35;

  /** m_intensity (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "New technique settings"
  })
  intensity = 0.0008;

  /** m_grainSize (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "New technique settings"
  })
  grainSize = 1.25;

  /** m_brightnessModifier (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "New technique settings"
  })
  brightnessModifier = -3;

  /** m_colored (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Common settings"
  })
  colored = true;

  /**
   * Carbon Tr2PPFilmGrainEffect::IsActive override.
   *
   * @returns {boolean} True when displayed with a positive intensity.
   * @carbon
   */
  IsActive()
  {
    return this.display && this.intensity > 0;
  }

}
