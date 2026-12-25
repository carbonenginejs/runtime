// Source: trinity/trinity/Sprite2d/Tr2SpriteObject.h
// Source: trinity/trinity/Sprite2d/Tr2SpriteObject.cpp
import { exposure as be } from "#be";
import { meta, type } from "#schema";
import { Tr2SpriteObjectBase } from "./Tr2SpriteObjectBase.js";
import { color } from "#math/color";
import { vec2 } from "#math/vec2";
import { vec4 } from "#math/vec4";
import { Tr2SpriteObjectBlendMode, Tr2SpriteObjectEffect, Tr2SpriteTarget } from "../generated/sprite2d/enums.js";

/**
 * Provides shared color, depth, blending, effect, glow, outline, shadow, and render-target state for drawable 2D sprites.
 * Carbon declares a protected `ValidateAndSetTextures` here (Tr2SpriteObject.h:100) but defines only Tr2TexturedSpriteObject's (Tr2SpriteObject.cpp:294), so it has no port on this class.
 *
 * @abstract
 */
@be.define({
  name: "Tr2SpriteObject",
  abstract: true,
  // Tr2SpriteObject.h:85: the C++ base list, in Carbon's order.
  inherit: [ Tr2SpriteObjectBase ],
  // Tr2SpriteObject_Blue.cpp:144-234, in Carbon's order.
  members: [
    [ be.ATTR_CHOOSER, "blendMode", be.READWRITE | be.ENUM | be.NOTIFY, "trinity.Tr2SpriteObjectBlendMode" ],
    [ be.ATTR_CHOOSER, "spriteTarget", be.READWRITE | be.ENUM | be.NOTIFY, "trinity.Tr2SpriteTarget" ],
    [ be.ATTR, "glowBrightness", be.READWRITE | be.NOTIFY ],
    [ be.ATTR_CHOOSER, "spriteEffect", be.READWRITE | be.ENUM | be.NOTIFY, "trinity.Tr2SpriteObjectEffect" ],
    [ be.ATTR, "color", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "depth", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "shadowOffset", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "shadowColor", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "glowFactor", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "glowExpand", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "glowColor", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "outlineColor", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "outlineThreshold", be.READWRITE | be.NOTIFY ]
  ],
  chainTo: Tr2SpriteObjectBase
})
export class Tr2SpriteObject extends Tr2SpriteObjectBase
{

  /**
   * m_blendMode (Tr2SpriteObjectBlendMode - enum Tr2SpriteObjectBlendMode) [READWRITE, ENUM, NOTIFY]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Sprite2d/Tr2SpriteObject_Blue.cpp:146); chooser Tr2SpriteObjectBlendModeChooser (trinity/trinity/Sprite2d/Tr2SpriteObject_Blue.cpp:17).
   */
  @type.int32
  @type.enum("trinity.Tr2SpriteObjectBlendMode")
  blendMode = 0;

  /**
   * m_spriteEffect (Tr2SpriteObjectEffect - enum Tr2SpriteObjectEffect) [READWRITE, ENUM, NOTIFY]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Sprite2d/Tr2SpriteObject_Blue.cpp:166); chooser Tr2SpriteObjectEffectChooser (trinity/trinity/Sprite2d/Tr2SpriteObject_Blue.cpp:32).
   */
  @type.int32
  @type.enum("trinity.Tr2SpriteObjectEffect")
  // Carbon TR2_SFX_COPY aliases ONE_TEXTURE.
  spriteEffect = Tr2SpriteObjectEffect.TR2_SFX_ONE_TEXTURE;

  /**
   * m_target (Tr2SpriteTarget - enum Tr2SpriteTarget) [READWRITE, ENUM, NOTIFY]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Sprite2d/Tr2SpriteObject_Blue.cpp:153); chooser Tr2SpriteTargetChooser (trinity/trinity/Sprite2d/Tr2SpriteObject_Blue.cpp:25).
   */
  @type.int32
  @type.enum("trinity.Tr2SpriteTarget")
  spriteTarget = 1;

  /** m_color (Color) [READWRITE, NOTIFY] */
  @type.color
  color = vec4.fromValues(1, 1, 1, 1);

  /** m_depth (float) [READWRITE, NOTIFY] */
  @type.float32
  depth = 0;

  /** m_glowBrightness (float) [READWRITE, NOTIFY] */
  @type.float32
  glowBrightness = 1;

  /** m_glowColor (Color) [READWRITE, NOTIFY] */
  @type.color
  glowColor = vec4.fromValues(1, 1, 1, 1);

  /** m_glowExpand (float) [READWRITE, NOTIFY] */
  @type.float32
  glowExpand = 0;

  /** m_glowFactor (float) [READWRITE, NOTIFY] */
  @type.float32
  glowFactor = 0;

  /** m_shadowOffset (Vector2) [READWRITE, NOTIFY] */
  @type.vec2
  @meta.ui({
    group: "Shadow"
  })
  shadowOffset = vec2.create();

  /** m_outlineColor (Color) [READWRITE, NOTIFY] */
  @type.color
  outlineColor = color.createLinear();

  /** m_outlineThreshold (float) [READWRITE, NOTIFY] */
  @type.float32
  outlineThreshold = 0;

  /** m_shadowColor (Color) [READWRITE, NOTIFY] */
  @type.color
  @meta.ui({
    group: "Shadow"
  })
  shadowColor = color.createLinear();

  static Tr2SpriteObjectBlendMode = Tr2SpriteObjectBlendMode;

  static Tr2SpriteObjectEffect = Tr2SpriteObjectEffect;

  static Tr2SpriteTarget = Tr2SpriteTarget;


  /**
   * Sets the regular draw state for this sprite.
   *
   * @implemented
   * @param {Tr2Sprite2dScene} renderer The scene whose render state is set.
   * @carbon
   */
  _SetRegularRenderState(renderer)
  {
    renderer.SetBlendmode(this.blendMode);
    renderer.SetSpriteTarget(this.spriteTarget);
    renderer.SetGlowBrightness(this.glowBrightness);
    renderer.SetColor(this.color);
    renderer.SetDepth(this.depth);
  }

  /**
   * Sets additive glow state without mutating the authored tint.
   *
   * @implemented
   * @param {Tr2Sprite2dScene} renderer The scene whose render state is set.
   * @carbon
   */
  _SetGlowRenderState(renderer)
  {
    const tint = vec4.alloc();
    try
    {
      vec4.copy(tint, this.glowColor);
      tint[3] *= this.color[3];
      renderer.SetBlendmode(Tr2SpriteObjectBlendMode.TR2_SBM_ADDX2);
      renderer.SetSpriteTarget(this.spriteTarget);
      renderer.SetGlowBrightness(this.glowBrightness);
      renderer.SetColor(tint);
      renderer.SetDepth(this.depth);
    }
    finally { vec4.unalloc(tint); }
  }

  /**
   * Sets shadow state, combining shadow and sprite opacity.
   *
   * @implemented
   * @param {Tr2Sprite2dScene} renderer The scene whose render state is set.
   * @carbon
   */
  _SetShadowRenderState(renderer)
  {
    const tint = vec4.alloc();
    try
    {
      vec4.copy(tint, this.shadowColor);
      tint[3] *= this.color[3];
      renderer.SetBlendmode(this.blendMode);
      renderer.SetSpriteTarget(this.spriteTarget);
      renderer.SetGlowBrightness(this.glowBrightness);
      renderer.SetColor(tint);
      renderer.SetDepth(this.depth);
    }
    finally { vec4.unalloc(tint); }
  }

  /**
   * Supplies the outline tint and alpha threshold.
   *
   * @implemented
   * @param {Tr2Sprite2dScene} renderer The scene whose outline state is set.
   * @carbon
   */
  _SetOutlineRenderState(renderer)
  {
    const tint = vec4.alloc();
    try
    {
      vec4.copy(tint, this.outlineColor);
      tint[3] *= this.color[3];
      renderer.SetOutlineColor(tint);
      renderer.SetOutlineThreshold(this.outlineThreshold);
    }
    finally { vec4.unalloc(tint); }
  }

  /**
   * Returns the native color value by copy.
   *
   * @implemented
   * @returns {vec4} A new copy of the colour.
   * @carbon
   */
  GetColor()
  {
    return vec4.clone(this.color); // alloc: native value return belongs to the caller
  }

  /**
   * Copies a changed color and invalidates ancestors.
   *
   * @implemented
   * @param {vec4} value The colour.
   * @carbon
   */
  SetColor(value)
  {
    if (this.color[0] === value[0] && this.color[1] === value[1] && this.color[2] === value[2] && this.color[3] === value[3]) return;

    vec4.copy(this.color, value);
    this.SetDirty();
  }
}
