import { meta } from "#schema";
// Source: trinity/trinity/Sprite2d/ITr2Sprite2dRenderer.h
// Promoted to hand-maintained source 2026-07-23 (Carbon-verified property shell; schema sprite2d/Tr2Sprite2dD3DVertex.json.).
import { Tr2Sprite2dClipRect } from "./Tr2Sprite2dClipRect.js";
import { type } from "#schema";
import { Tr2Sprite2dVertexBase } from "./Tr2Sprite2dVertexBase.js";
import { vec4 } from "#math/vec4";

/**
 * Extends a Sprite2D vertex with the clip, glow, transform, blend, tiling, and outline data consumed by the renderer.
 *
 * @carbon
 */
@meta.define({
  name: "Tr2Sprite2dD3DVertex",
  chainTo: Tr2Sprite2dVertexBase
})
export class Tr2Sprite2dD3DVertex extends Tr2Sprite2dVertexBase
{

  /**
   * clipRect (Tr2Sprite2dClipRect)
   *
   * @carbon
   */
  @type.object.embed("Tr2Sprite2dClipRect")
  clipRect = new Tr2Sprite2dClipRect();

  /**
   * glowBrightness (float). Carbon leaves it unset.
   *
   * @carbon
   */
  @type.float32
  glowBrightness = 0;

  /**
   * transformIndex (uint8_t). Carbon leaves it unset.
   *
   * @carbon
   */
  @type.uint8
  transformIndex = 0;

  /**
   * blendMode (uint8_t). Carbon leaves it unset.
   *
   * @carbon
   */
  @type.uint8
  blendMode = 0;

  /**
   * spriteEffect (uint8_t). Carbon leaves it unset.
   *
   * @carbon
   */
  @type.uint8
  spriteEffect = 0;

  /**
   * tileMode (uint8_t). Carbon leaves it unset.
   *
   * @carbon
   */
  @type.uint8
  tileMode = 0;

  /**
   * outlineColor (Color)
   *
   * @carbon
   */
  @type.color
  outlineColor = vec4.create();

  /**
   * outlineThreshold (float). Carbon leaves it unset.
   *
   * @carbon
   */
  @type.float32
  outlineThreshold = 0;

}
