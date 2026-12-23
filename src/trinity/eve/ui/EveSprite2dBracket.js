import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/EveSprite2dBracket.h
// Source: trinity/trinity/EveSprite2dBracket.cpp
import { vec2 } from "#math/vec2";
import { vec4 } from "#math/vec4";
import { type } from "#schema";


/**
 * Screen-space bracket drawn from an atlas icon, carrying its own colour, 2D
 * translation and display flag.
 */
@be.define({
  name: "EveSprite2dBracket",
  // EveSprite2dBracket.h:10-11: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSprite2dBracket_Blue.cpp:10-31, in Carbon's order.
  members: [
    [ be.ATTR, "display", be.READWRITE ],
    [ be.ATTR, "translation", be.READWRITE ],
    [ be.ATTR, "icon", be.READWRITE ],
    [ be.ATTR, "color", be.READWRITE ]
  ]
})

export class EveSprite2dBracket extends IRoot
{
  /** m_color (Color) [READWRITE] */
  @type.color
  color = vec4.fromValues(1, 1, 1, 1);

  /** m_icon (Tr2AtlasTexturePtr) [READWRITE] */
  @type.object.ref("Tr2AtlasTexture")
  icon = null;

  /** m_display (bool) [READWRITE] */
  @type.boolean
  display = true;

  /** m_translation (Vector2) [READWRITE] */
  @type.vec2
  translation = vec2.create();

  /**
   * Copies the bracket translation into caller-provided storage.
   *
   * @adapted Carbon returns Vector2 by value; JavaScript fills a caller-supplied vec2.
   * @carbon
   * @param {vec2} out Receives the translation.
   * @returns {vec2} `out`.
   */
  GetTranslation(out)
  {
    return vec2.copy(out, this.translation);
  }

  /**
   * Replaces the bracket translation while preserving field identity.
   *
   * @implemented
   * @carbon
   * @param {vec2} value The translation to copy.
   */
  SetTranslation(value)
  {
    vec2.copy(this.translation, value);
  }

  /**
   * Gets the authored atlas icon.
   *
   * @implemented
   * @carbon
   * @returns {Tr2AtlasTexture|null} The atlas icon.
   */
  GetIcon()
  {
    return this.icon;
  }

  /**
   * Gets the mutable authored color container.
   *
   * @implemented
   * @carbon
   * @returns {vec4} The colour itself.
   */
  GetColor()
  {
    return this.color;
  }

  /**
   * Sets whether the bracket is displayed.
   *
   * @implemented
   * @carbon
   * @param {boolean} display True to display the bracket.
   */
  SetDisplay(display)
  {
    this.display = Boolean(display);
  }

  /**
   * Gets whether the bracket is displayed.
   *
   * @implemented
   * @carbon
   * @returns {boolean} True when the bracket is displayed.
   */
  IsDisplay()
  {
    return this.display;
  }

}
