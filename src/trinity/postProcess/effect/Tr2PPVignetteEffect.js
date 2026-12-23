// Source: trinity/trinity/PostProcess/Effects/Tr2PPVignetteEffect.h
import { exposure as be } from "#be";
// Promoted to hand-maintained source 2026-07-23 (Carbon-verified property shell; schema postProcess/Tr2PPVignetteEffect.json.).
import { type } from "#schema";
import { Tr2PPEffect } from "./Tr2PPEffect.js";
import { vec2 } from "#math/vec2";
import { vec4 } from "#math/vec4";

/** Carries the shape, detail textures, scrolling, color, opacity, and oscillation settings for a post-process vignette. */
@be.define({
  name: "Tr2PPVignetteEffect",
  // Tr2PPVignetteEffect.h:10-11: the C++ base list, in Carbon's order.
  inherit: [ Tr2PPEffect ],
  // Tr2PPVignetteEffect_Blue.cpp:10-26, in Carbon's order.
  interfaces: [ Tr2PPEffect ],
  members: [
    [ be.ATTR, "shapePath", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "detailPath", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "detail1Size", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "detail2Size", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "detail1Scroll", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "detail2Scroll", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "color", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "opacity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "intensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sineFrequency", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sineMinimum", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sineMaximum", be.READWRITE | be.PERSIST ]
  ],
  chainTo: Tr2PPEffect
})
export class Tr2PPVignetteEffect extends Tr2PPEffect
{

  /** m_intensity (float) [READWRITE, PERSIST] */
  @type.float32
  intensity = 0;

  /** m_color (Color) [READWRITE, PERSIST] */
  @type.color
  color = vec4.fromValues(1, 1, 1, 1);

  /** m_detail1Scroll (Vector2) [READWRITE, PERSIST] */
  @type.vec2
  detail1Scroll = vec2.create();

  /** m_detail1Size (Vector2) [READWRITE, PERSIST] */
  @type.vec2
  detail1Size = vec2.fromValues(16, 16);

  /** m_detail2Scroll (Vector2) [READWRITE, PERSIST] */
  @type.vec2
  detail2Scroll = vec2.create();

  /** m_detail2Size (Vector2) [READWRITE, PERSIST] */
  @type.vec2
  detail2Size = vec2.fromValues(16, 16);

  /** m_detailPath (BlueSharedString) [READWRITE, PERSIST] */
  @type.path("TriTextureRes")
  detailPath = "res:/texture/global/white.dds";

  /** m_opacity (float) [READWRITE, PERSIST] */
  @type.float32
  opacity = 0;

  /** m_shapePath (BlueSharedString) [READWRITE, PERSIST] */
  @type.path("TriTextureRes")
  shapePath = "res:/texture/global/black.dds";

  /** m_sineFrequency (float) [READWRITE, PERSIST] */
  @type.float32
  sineFrequency = 1;

  /** m_sineMaximum (float) [READWRITE, PERSIST] */
  @type.float32
  sineMaximum = 1;

  /** m_sineMinimum (float) [READWRITE, PERSIST] */
  @type.float32
  sineMinimum = 0;

  /**
   * Carbon Tr2PPVignetteEffect::IsActive override.
   *
   * @returns {boolean} True when displayed with a positive intensity and opacity.
   * @carbon
   */
  IsActive()
  {
    return this.display && this.intensity > 0 && this.opacity > 0;
  }

}
