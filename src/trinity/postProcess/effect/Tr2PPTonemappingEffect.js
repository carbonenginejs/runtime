// Source: trinity/trinity/PostProcess/Effects/Tr2PPTonemappingEffect.h
// Source: trinity/trinity/PostProcess/Effects/Tr2PPTonemappingEffect.cpp
import { exposure as be } from "#be";
import { meta, type } from "#schema";
import { Tr2PPEffect } from "./Tr2PPEffect.js";
import { blueEnums } from "#enums/CjsBlueEnumRegistry";

/** The anonymous enum behind m_method (Tr2PPTonemappingEffect.h:39-43). */
const TonemappingEffectMethod = Object.freeze({ Uncharted2: 0, Aces: 1, AgX: 2 });

// The C++ enum is anonymous and unregistered; the chooser names it (trinity/trinity/PostProcess/Effects/Tr2PPTonemappingEffect_Blue.cpp:8).
blueEnums.Create("trinity.TonemappingEffectMethodChooser", TonemappingEffectMethod, {
  chooser: [
    { name: "Aces (new)", value: TonemappingEffectMethod.Aces, description: "Aces tonemapper introduced in Frontier." },
    { name: "AgX (new)", value: TonemappingEffectMethod.AgX, description: "AgX tonemapper used in Frontier." },
    { name: "Uncharted 2 (old)", value: TonemappingEffectMethod.Uncharted2, description: "Uncharted 2 tonemapper used in Eve" }
  ]
});


/**
 * Tonemapping curve selection - Uncharted2, ACES or AgX - together with the toe,
 * shoulder and clipping parameters that shape it.
 */
@be.define({
  name: "Tr2PPTonemappingEffect",
  // Tr2PPTonemappingEffect.h:7-8: the C++ base list, in Carbon's order.
  inherit: [ Tr2PPEffect ],
  // Tr2PPTonemappingEffect_Blue.cpp:17-53, in Carbon's order.
  interfaces: [ Tr2PPEffect ],
  members: [
    [ be.ATTR_CHOOSER, "method", be.READWRITE | be.PERSIST | be.ENUM, "trinity.TonemappingEffectMethodChooser" ],
    [ be.ATTR, "slope", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "toe", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "shoulder", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "blackClip", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "whiteClip", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "blueCorrection", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "useSweeteners", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "shoulderStrength", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "linearStrength", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "linearAngle", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "toeStrength", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "toeNumerator", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "toeDenominator", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "whiteScale", be.READWRITE | be.PERSIST ]
  ],
  chainTo: Tr2PPEffect
})
export class Tr2PPTonemappingEffect extends Tr2PPEffect
{

  /** Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/PostProcess/Effects/Tr2PPTonemappingEffect_Blue.cpp:20); chooser TonemappingEffectMethodChooser (trinity/trinity/PostProcess/Effects/Tr2PPTonemappingEffect_Blue.cpp:8). */
  @type.int32
  @type.enum("trinity.TonemappingEffectMethodChooser")
  method = Tr2PPTonemappingEffect.Aces;

  /** m_aces.m_toe (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Aces (new)",
    min: 0,
    max: 1
  })
  toe = 0.55;

  /** m_aces.m_shoulder (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Aces (new)",
    min: 0,
    max: 1
  })
  shoulder = 0.26;

  /** m_aces.m_blackClip (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Aces (new)",
    min: 0,
    max: 1
  })
  blackClip = 0;

  /** m_aces.m_whiteClip (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Aces (new)",
    min: 0,
    max: 1
  })
  whiteClip = 0.04;

  /** m_aces.m_blueCorrection (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Aces (new)",
    min: 0,
    max: 1
  })
  blueCorrection = 0;

  /** m_aces.m_slope (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Aces (new)",
    min: 0,
    max: 3
  })
  slope = 0.88;

  /** m_aces.m_scale (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Aces (new)",
    min: 0,
    max: 3
  })
  scale = 1;

  /** m_aces.m_useSweeteners (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Aces (new)"
  })
  useSweeteners = true;

  /** m_uncharted2.m_shoulderStrength (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Uncharted 2 (old)"
  })
  shoulderStrength = 0.125;

  /** m_uncharted2.m_linearStrength (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Uncharted 2 (old)"
  })
  linearStrength = 0.25;

  /** m_uncharted2.m_linearAngle (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Uncharted 2 (old)"
  })
  linearAngle = 0.1;

  /** m_uncharted2.m_toeStrength (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Uncharted 2 (old)"
  })
  toeStrength = 0.15;

  /** m_uncharted2.m_toeNumerator (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Uncharted 2 (old)"
  })
  toeNumerator = 0.021;

  /** m_uncharted2.m_toeDenominator (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Uncharted 2 (old)"
  })
  toeDenominator = 0.3;

  /** m_uncharted2.m_whiteScale (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Uncharted 2 (old)"
  })
  whiteScale = 2.5;

  static Method = TonemappingEffectMethod;

  static Uncharted2 = 0;

  static Aces = 1;

  static AgX = 2;

}
